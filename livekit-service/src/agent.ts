import {
  type JobContext,
  type JobProcess,
  ServerOptions,
  cli,
  defineAgent,
  getJobContext,
  llm,
  metrics,
  voice,
} from '@livekit/agents';
import * as silero from '@livekit/agents-plugin-silero';
// Model plugins for self-hosted deployment (replaces LiveKit Inference)
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as openai from '@livekit/agents-plugin-openai';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({ path: '.env.local' });

/**
 * Metadata passed from the frontend via participant token.
 * Contains form context and configuration for the agent.
 */
type ParticipantMetadata = {
  formId: string;
  locale: string;
  availableFields: string[];
  systemPromptExtension?: string;
};

/**
 * Parse participant metadata from JSON string.
 */
function parseParticipantMetadata(metadataJson: string | undefined): ParticipantMetadata | null {
  if (!metadataJson) {
    return null;
  }
  try {
    return JSON.parse(metadataJson) as ParticipantMetadata;
  } catch (error) {
    console.error('[FormAssistant] Failed to parse participant metadata:', error);
    return null;
  }
}

/**
 * Helper function to get the first remote participant (the user) from the room.
 */
function getRemoteParticipant() {
  const ctx = getJobContext();
  const participants = Array.from(ctx.room.remoteParticipants.values());
  if (participants.length === 0) {
    throw new Error('No remote participants found');
  }
  return participants[0];
}

/**
 * Helper function to perform RPC call to the frontend.
 */
async function callFrontendRpc(method: string, payload: unknown): Promise<string> {
  const ctx = getJobContext();
  const participant = getRemoteParticipant();

  if (!participant) {
    throw new Error('No remote participant available for RPC call');
  }

  const response = await ctx.room.localParticipant!.performRpc({
    destinationIdentity: participant.identity,
    method,
    payload: JSON.stringify(payload),
    responseTimeout: 5000,
  });

  return response;
}

/**
 * Form Assistant - Voice AI agent for form interactions.
 * 
 * Provides tools for:
 * - Suggesting field values with reasoning
 * - Highlighting fields to draw attention
 * - Navigating multi-step forms
 * - Getting current form context
 */
class FormAssistant extends voice.Agent {
  /** Metadata from the participant (form context) */
  private metadata: ParticipantMetadata | null;

  constructor(metadata: ParticipantMetadata | null = null) {
    // Build dynamic instructions based on metadata
    const baseInstructions = `You are a helpful voice AI assistant helping users fill out a form. The user is interacting with you via voice.

Your primary role is to:
1. Help users understand form fields and what information is needed
2. Suggest values for form fields when the user provides information
3. Highlight specific fields when discussing them to help users locate them
4. Answer questions about the form or guide users through the process

When a user provides information for a field:
- Use the editField tool to suggest the value
- Always provide clear reasoning for your suggestion
- Confirm with the user that the suggestion is correct

When discussing a specific field:
- Use the highlightField tool to draw attention to it
- This helps users locate the field you're referring to

Your responses should be:
- Concise and conversational (suitable for voice)
- Without complex formatting, emojis, or special characters
- Helpful and patient

If you need to understand the current state of the form, use the getFormContext tool.`;

    // Add form context to instructions if available
    const formContext = metadata
      ? `\n\nFORM CONTEXT:
- Form ID: ${metadata.formId}
- User locale: ${metadata.locale}
- Available fields: ${metadata.availableFields.join(', ')}${metadata.systemPromptExtension ? `\n\nADDITIONAL INSTRUCTIONS:\n${metadata.systemPromptExtension}` : ''}`
      : '';

    super({
      instructions: baseInstructions + formContext,

      tools: {
        /**
         * Suggest a value for a form field.
         */
        editField: llm.tool({
          description: `Suggest a value for a form field. Use this when the user provides information that should be entered into a specific field. Always include reasoning to explain why you're suggesting this value.`,
          parameters: z.object({
            fieldName: z.string().describe('The name/ID of the field to edit (e.g., "firstName", "email", "phoneNumber")'),
            suggestedValue: z.union([
              z.string(),
              z.number(),
              z.boolean(),
              z.array(z.string()),
            ]).describe('The value to suggest for the field'),
            reasoning: z.string().describe('Explanation of why this value is being suggested, based on what the user said'),
          }),
          execute: async ({ fieldName, suggestedValue, reasoning }) => {
            console.log(`[FormAssistant] editField: ${fieldName} = ${JSON.stringify(suggestedValue)}`);
            try {
              const result = await callFrontendRpc('editField', { fieldName, suggestedValue, reasoning });
              return result === 'success'
                ? `Successfully suggested "${suggestedValue}" for the ${fieldName} field.`
                : result;
            } catch (error) {
              console.error('[FormAssistant] editField error:', error);
              return `Failed to suggest value for ${fieldName}: ${error instanceof Error ? error.message : 'Unknown error'}`;
            }
          },
        }),

        /**
         * Highlight a field to draw user attention.
         */
        highlightField: llm.tool({
          description: `Highlight a form field to draw the user's attention to it. Use this when discussing a specific field to help the user locate it visually.`,
          parameters: z.object({
            fieldName: z.string().describe('The name/ID of the field to highlight'),
          }),
          execute: async ({ fieldName }) => {
            console.log(`[FormAssistant] highlightField: ${fieldName}`);
            try {
              const result = await callFrontendRpc('highlightField', { fieldName });
              return result === 'success'
                ? `Highlighted the ${fieldName} field.`
                : result;
            } catch (error) {
              console.error('[FormAssistant] highlightField error:', error);
              return `Failed to highlight ${fieldName}: ${error instanceof Error ? error.message : 'Unknown error'}`;
            }
          },
        }),

        /**
         * Navigate to a different step in multi-step forms.
         */
        navigateForm: llm.tool({
          description: `Navigate to a different step or section in a multi-step form. Use this when the user wants to go to the next step, previous step, or a specific step.`,
          parameters: z.object({
            direction: z.enum(['next', 'previous', 'goto']).describe('Navigation direction: "next" for next step, "previous" for previous step, "goto" for specific step'),
            step: z.number().optional().describe('The step number to navigate to (required when direction is "goto")'),
          }),
          execute: async ({ direction, step }) => {
            console.log(`[FormAssistant] navigateForm: ${direction}${step !== undefined ? ` to step ${step}` : ''}`);
            try {
              const result = await callFrontendRpc('navigateForm', { direction, step });
              return result;
            } catch (error) {
              console.error('[FormAssistant] navigateForm error:', error);
              return `Failed to navigate: ${error instanceof Error ? error.message : 'Unknown error'}`;
            }
          },
        }),

        /**
         * Get current form context and field state.
         */
        getFormContext: llm.tool({
          description: `Get the current state of the form, including available fields and their current values. Use this to understand what fields are available and what has already been filled in.`,
          parameters: z.object({}),
          execute: async () => {
            console.log(`[FormAssistant] getFormContext`);
            try {
              const result = await callFrontendRpc('getFormContext', {});
              const context = JSON.parse(result) as {
                formId: string;
                fieldIds: string[];
                fieldState: Record<string, { value: unknown; isHighlighted: boolean }>;
              };

              // Format the response for the LLM
              const filledFields = Object.entries(context.fieldState)
                .filter(([, state]) => state.value !== undefined && state.value !== '')
                .map(([id, state]) => `${id}: ${JSON.stringify(state.value)}`)
                .join(', ');

              const emptyFields = context.fieldIds
                .filter(id => {
                  const state = context.fieldState[id];
                  return !state?.value || state.value === '';
                })
                .join(', ');

              return `Form: ${context.formId}\nFilled fields: ${filledFields || 'none'}\nEmpty fields: ${emptyFields || 'none'}`;
            } catch (error) {
              console.error('[FormAssistant] getFormContext error:', error);
              return `Failed to get form context: ${error instanceof Error ? error.message : 'Unknown error'}`;
            }
          },
        }),
      },
    });

    // Store metadata for potential later use
    this.metadata = metadata;
  }
}

export default defineAgent({
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load();
  },
  entry: async (ctx: JobContext) => {
    // Wait for a participant to join and read their metadata
    // The first remote participant is the user with form context
    let participantMetadata: ParticipantMetadata | null = null;

    // Check for existing participants
    const existingParticipants = Array.from(ctx.room.remoteParticipants.values());
    const firstParticipant = existingParticipants[0];
    if (firstParticipant) {
      participantMetadata = parseParticipantMetadata(firstParticipant.metadata);
      console.log('[FormAssistant] Received participant metadata:', participantMetadata);
    }

    // Listen for new participants joining
    ctx.room.on('participantConnected', (participant) => {
      if (!participantMetadata) {
        participantMetadata = parseParticipantMetadata(participant.metadata);
        console.log('[FormAssistant] Received participant metadata on connect:', participantMetadata);
      }
    });

    // Self-hosted voice AI pipeline using model plugins
    // Each plugin requires its own API key - see .env.example
    const session = new voice.AgentSession({
      // Speech-to-text (STT) - OpenAI Whisper
      // Requires OPENAI_API_KEY environment variable
      // See: https://docs.livekit.io/agents/models/stt/plugins/openai/
      stt: new openai.STT({
        model: 'whisper-1',
        language: 'en',
      }),

      // Large Language Model (LLM) - OpenAI GPT-4o
      // Requires OPENAI_API_KEY environment variable
      // See: https://docs.livekit.io/agents/models/llm/plugins/openai/
      llm: new openai.LLM({
        model: 'gpt-5.2',
      }),

      // Text-to-speech (TTS) - ElevenLabs
      // Requires ELEVEN_API_KEY environment variable
      // See: https://docs.livekit.io/agents/models/tts/plugins/elevenlabs/
      tts: new elevenlabs.TTS({
        voice: {
          id: 'JBFqnCBsd6RMkjVDRZzb',
          name: 'George',
          category: 'premade',
        },
        model: 'eleven_flash_v2_5',
      }),

      // VAD (Voice Activity Detection) - Silero VAD
      // See: https://docs.livekit.io/agents/build/turns
      vad: ctx.proc.userData.vad! as silero.VAD,
      voiceOptions: {
        // Allow the LLM to generate a response while waiting for the end of turn
        preemptiveGeneration: true,
      },
    });

    // Alternative: Use OpenAI Realtime API for speech-to-speech (lower latency)
    // Requires OPENAI_API_KEY environment variable
    // const session = new voice.AgentSession({
    //   llm: new openai.realtime.RealtimeModel({ voice: 'alloy' }),
    // });

    // Metrics collection, to measure pipeline performance
    // For more information, see https://docs.livekit.io/agents/build/metrics/
    const usageCollector = new metrics.UsageCollector();
    session.on(voice.AgentSessionEventTypes.MetricsCollected, (ev) => {
      metrics.logMetrics(ev.metrics);
      usageCollector.collect(ev.metrics);
    });

    const logUsage = async () => {
      const summary = usageCollector.getSummary();
      console.log(`Usage: ${JSON.stringify(summary)}`);
    };

    ctx.addShutdownCallback(logUsage);

    // Start the session, which initializes the voice pipeline and warms up the models
    // Note: noiseCancellation is omitted for self-hosted (LiveKit Cloud feature)
    await session.start({
      agent: new FormAssistant(participantMetadata),
      room: ctx.room,
    });

    // Join the room and connect to the user
    await ctx.connect();
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
