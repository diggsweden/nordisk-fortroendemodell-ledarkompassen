import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import {
  cli,
  defineAgent,
  type JobContext,
  type JobProcess,
  metrics,
  ServerOptions,
  voice,
} from "@livekit/agents";
// Model plugins for self-hosted deployment (replaces LiveKit Inference)
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as openai from "@livekit/agents-plugin-openai";
import * as silero from "@livekit/agents-plugin-silero";
import nextEnv from "@next/env";
import { FormsurfLLM } from "./formsurf-llm.ts";
import { filterMarkdown } from "./tts-transforms.ts";

// Load env files in Next.js priority order:
// .env, .env.local, .env.{NODE_ENV}, .env.{NODE_ENV}.local
nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

// =============================================================================
// Configuration
// =============================================================================

const LOG_PREFIX = "[VoiceProxy]";

// Surface unhandled rejections with full Error info. The LiveKit framework
// logs rejections via `pino({ error: reason })`, but pino's Error serializer
// only triggers on key `err` — and Error fields are non-enumerable, so they
// serialize as `{}`. This handler gives us the actual message/stack.
process.on("unhandledRejection", (reason) => {
  if (reason instanceof Error) {
    console.error(
      `${LOG_PREFIX} Unhandled rejection:`,
      reason.message,
      reason.stack,
    );
  } else {
    console.error(`${LOG_PREFIX} Unhandled rejection (non-Error):`, reason);
  }
});

/**
 * Formsurf API URL for the chat endpoint.
 * Set via FORMSURF_API_URL environment variable.
 */
const FORMSURF_API_URL = process.env.FORMSURF_API_URL;

/**
 * Model configuration from environment variables.
 * These allow runtime configuration without code changes.
 */
const STT_MODEL = process.env.STT_MODEL ?? "whisper-1";
const TTS_MODEL = process.env.TTS_MODEL ?? "eleven_flash_v2_5";
const TTS_VOICE_ID = process.env.TTS_VOICE_ID ?? "JBFqnCBsd6RMkjVDRZzb";

// =============================================================================
// Types
// =============================================================================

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

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Parse participant metadata from JSON string.
 */
function parseParticipantMetadata(
  metadataJson: string | undefined,
): ParticipantMetadata | null {
  if (!metadataJson) {
    return null;
  }
  try {
    return JSON.parse(metadataJson) as ParticipantMetadata;
  } catch (error) {
    console.error(`${LOG_PREFIX} Failed to parse participant metadata:`, error);
    return null;
  }
}

// =============================================================================
// Form Assistant
// =============================================================================

/**
 * Form Assistant - Voice AI agent that proxies to formsurf's /api/chat.
 *
 * Uses FormsurfLLM as the LLM provider, which sends requests to
 * formsurf's /api/chat endpoint — ensuring identical AI logic
 * between text and voice modes.
 */
class FormAssistant extends voice.Agent {
  constructor() {
    // Minimal instructions - the API provides the full system prompt
    super({
      instructions: "Voice assistant for form interactions.",
      useTtsAlignedTranscript: false,
    });
  }

  override async ttsNode(
    text: NodeReadableStream<string>,
    modelSettings: voice.ModelSettings,
  ) {
    const filtered = filterMarkdown(text as unknown as ReadableStream<string>);
    return super.ttsNode(
      filtered as unknown as NodeReadableStream<string>,
      modelSettings,
    );
  }
}

// =============================================================================
// Agent Definition
// =============================================================================

export default defineAgent({
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load();
  },
  entry: async (ctx: JobContext) => {
    console.log(`${LOG_PREFIX} Agent entry - initializing voice pipeline`);

    if (!FORMSURF_API_URL) {
      throw new Error("FORMSURF_API_URL is not set");
    }

    console.log(`${LOG_PREFIX} Formsurf API URL: ${FORMSURF_API_URL}`);

    // Connect to room first (required for waitForParticipant)
    await ctx.connect();
    console.log(`${LOG_PREFIX} Connected to room, waiting for participant...`);

    // Wait for a participant to join using built-in method
    // This rejects if the room disconnects, cleanly ending the agent
    const participant = await ctx.waitForParticipant();
    const participantMetadata = parseParticipantMetadata(participant.metadata);
    console.log(
      `${LOG_PREFIX} Participant joined with metadata:`,
      participantMetadata,
    );

    // Extract language code from locale (e.g., "sv-SE" → "sv", "en" → "en")
    // OpenAI Whisper uses ISO-639-1 language codes
    const language = participantMetadata?.locale?.split("-")[0] ?? "sv";
    console.log(
      `${LOG_PREFIX} Using language: ${language} (from locale: ${participantMetadata?.locale ?? "default"})`,
    );

    // Stable conversation ID for this voice session
    const conversationId = crypto.randomUUID();

    // Voice AI pipeline configuration
    // - STT and TTS are handled by model plugins
    // - LLM is proxied to formsurf /api/chat via FormsurfLLM
    const session = new voice.AgentSession({
      // Speech-to-text (STT) - OpenAI Whisper
      // Requires OPENAI_API_KEY environment variable
      // Language is derived from participant metadata locale
      stt: new openai.STT({
        model: STT_MODEL,
        language,
      }),

      // LLM - proxied to formsurf /api/chat for consistent behavior
      // between text and voice modes
      llm: new FormsurfLLM({
        apiUrl: FORMSURF_API_URL,
        conversationId,
      }),

      // Text-to-speech (TTS) - ElevenLabs
      // Requires ELEVEN_API_KEY environment variable
      tts: new elevenlabs.TTS({
        language,
        voiceId: TTS_VOICE_ID,
        model: TTS_MODEL,
      }),

      // VAD (Voice Activity Detection) - Silero VAD
      // biome-ignore lint/style/noNonNullAssertion: prewarmed in prewarm callback.
      vad: ctx.proc.userData.vad! as silero.VAD,
      voiceOptions: {
        preemptiveGeneration: true,
      },
    });

    // Metrics collection for pipeline performance monitoring
    const usageCollector = new metrics.UsageCollector();
    session.on(voice.AgentSessionEventTypes.MetricsCollected, (ev) => {
      metrics.logMetrics(ev.metrics);
      usageCollector.collect(ev.metrics);
    });

    const logUsage = async () => {
      const summary = usageCollector.getSummary();
      console.log(`${LOG_PREFIX} Usage summary: ${JSON.stringify(summary)}`);
    };

    ctx.addShutdownCallback(logUsage);

    // Start the session with FormAssistant and FormsurfLLM
    console.log(`${LOG_PREFIX} Starting voice session...`);
    await session.start({
      agent: new FormAssistant(),
      room: ctx.room,
    });

    console.log(`${LOG_PREFIX} Voice session started, ready for interaction`);
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
