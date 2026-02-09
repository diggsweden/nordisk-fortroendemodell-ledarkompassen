import { ReadableStream } from "node:stream/web";
import { fileURLToPath } from "node:url";
import {
  cli,
  defineAgent,
  getJobContext,
  type JobContext,
  type JobProcess,
  type llm,
  metrics,
  ServerOptions,
  voice,
} from "@livekit/agents";
// Model plugins for self-hosted deployment (replaces LiveKit Inference)
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as openai from "@livekit/agents-plugin-openai";
import * as silero from "@livekit/agents-plugin-silero";
import nextEnv from "@next/env";

// Load env files in Next.js priority order:
// .env, .env.local, .env.{NODE_ENV}, .env.{NODE_ENV}.local
nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

// =============================================================================
// Configuration
// =============================================================================

const LOG_PREFIX = "[VoiceProxy]";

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
const LLM_FALLBACK_MODEL = process.env.LLM_FALLBACK_MODEL ?? "gpt-4o-mini";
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

/**
 * Form context returned from the frontend via RPC.
 * Mirrors the data sent by chat-provider.tsx sendMessage.
 */
type FormContext = {
  formId: string;
  locale: string;
  fieldState: Record<string, unknown>;
};

/**
 * Relevant SSE event types from toUIMessageStreamResponse.
 */
type SSEEvent =
  | { type: "start"; messageId?: string }
  | { type: "text-delta"; delta: string; id: string }
  | {
      type: "tool-input-available";
      toolCallId: string;
      toolName: string;
      input: Record<string, unknown>;
    }
  | { type: "tool-output-available"; toolCallId: string; output: unknown }
  | { type: "finish" }
  | { type: string }; // catch-all for events we ignore

/**
 * Parsed result from consuming one SSE stream.
 */
type StreamResult = {
  textChunks: string[];
  clientToolCalls: PendingToolCall[];
  messageId: string | null;
};

/**
 * Pending tool call that may need to be forwarded to the client.
 */
type PendingToolCall = {
  name: string;
  arguments: Record<string, unknown>;
  toolCallId: string;
};

/**
 * Tool result from RPC execution.
 */
type ToolResult = {
  toolCallId: string;
  toolName: string;
  result: unknown;
  success: boolean;
};

/**
 * Message format for the /api/chat endpoint (matches ChatRequestSchema).
 */
type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  parts: Array<
    | { type: "text"; text: string }
    | {
        type: string; // 'tool-${toolName}' e.g., 'tool-editField'
        toolCallId: string;
        state: "output-available";
        input: Record<string, unknown>;
        output: unknown;
      }
  >;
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

/**
 * Helper function to get the first remote participant (the user) from the room.
 */
function getRemoteParticipant() {
  const ctx = getJobContext();
  const participants = Array.from(ctx.room.remoteParticipants.values());
  if (participants.length === 0) {
    throw new Error("No remote participants found");
  }
  return participants[0];
}

/**
 * Helper function to perform RPC call to the frontend.
 */
async function callFrontendRpc(
  method: string,
  payload: unknown,
): Promise<string> {
  const ctx = getJobContext();
  const participant = getRemoteParticipant();

  if (!participant) {
    throw new Error("No remote participant available for RPC call");
  }

  // biome-ignore lint/style/noNonNullAssertion: idk.
  const response = await ctx.room.localParticipant!.performRpc({
    destinationIdentity: participant.identity,
    method,
    payload: JSON.stringify(payload),
    responseTimeout: 10000, // Increased timeout for API calls
  });

  return response;
}

/**
 * Form Assistant - Voice AI agent that proxies to formsurf's /api/chat.
 *
 * Instead of defining tools locally, this agent overrides llmNode() to call
 * the formsurf API, ensuring identical AI logic between text and voice modes.
 *
 * The agent:
 * 1. Fetches form context from frontend via RPC
 * 2. Calls formsurf /api/chat with conversation + context
 * 3. Parses SSE stream for text and tool calls
 * 4. Forwards client-side tool calls to frontend via RPC
 * 5. Streams text responses for TTS
 */
class FormAssistant extends voice.Agent {
  /** Metadata from the participant (form context) */
  // biome-ignore lint/correctness/noUnusedPrivateClassMembers: boilerplate.
  private metadata: ParticipantMetadata | null;

  /** Stable conversation ID for the voice session */
  private conversationId = crypto.randomUUID();

  constructor(metadata: ParticipantMetadata | null = null) {
    // Minimal instructions - the API provides the full system prompt
    super({
      instructions: "Voice assistant for form interactions.",
    });

    this.metadata = metadata;
  }

  /**
   * Override llmNode to proxy requests to formsurf's /api/chat endpoint.
   *
   * This replaces the default LLM behavior with an API call that:
   * - Uses the same AI logic as the text chat
   * - Has access to all tools (editFields, highlightFields, navigateForm, searchKnowledge)
   * - Receives full form context and field metadata
   * - Server-side tools (searchKnowledge) resolve within the stream via stepCountIs(2)
   * - Loops on client-side tool calls until the AI produces a final text response
   */
  override async llmNode(
    chatCtx: llm.ChatContext,
    toolCtx: llm.ToolContext,
    modelSettings: voice.ModelSettings,
  ): Promise<ReadableStream<llm.ChatChunk | string> | null> {
    // These parameters are part of the interface but not used in our proxy implementation
    void toolCtx;
    void modelSettings;

    const startTime = Date.now();

    // Extract the last user message from chatCtx
    const chatMessages = chatCtx.items.filter(
      (item): item is llm.ChatMessage => item.type === "message",
    );

    const lastMessage = chatMessages.at(-1);

    console.log(`${LOG_PREFIX} llmNode called`, {
      messageCount: chatMessages.length,
      lastMessage: lastMessage?.textContent?.slice(0, 100),
    });

    if (!lastMessage?.textContent) {
      console.warn(`${LOG_PREFIX} No last message text content`);
      return null;
    }

    try {
      // 1. Get form context via RPC
      console.log(`${LOG_PREFIX} Fetching form context via RPC...`);
      const formContextJson = await callFrontendRpc("getFullFormContext", {});
      const formContext: FormContext = JSON.parse(formContextJson);

      console.log(`${LOG_PREFIX} Form context received`, {
        formId: formContext.formId,
        locale: formContext.locale,
        fieldCount: Object.keys(formContext.fieldState).length,
      });

      // 2. First call: user message
      let result = await this.callChatApi(formContext, {
        id: `voice-msg-${Date.now()}`,
        role: "user",
        parts: [{ type: "text", text: lastMessage.textContent }],
      });

      // 3. Loop only for client tool calls
      const allTextChunks: string[] = [...result.textChunks];
      let iteration = 1;

      while (result.clientToolCalls.length > 0) {
        iteration++;
        console.log(
          `${LOG_PREFIX} Client tools to execute: ${String(result.clientToolCalls.length)}, iteration ${String(iteration)}`,
        );

        // Execute client tools via RPC
        const toolResults = await this.executeClientTools(
          result.clientToolCalls,
        );

        // Re-fetch form context (tools may have changed field values)
        const freshContextJson = await callFrontendRpc(
          "getFullFormContext",
          {},
        );
        const freshContext: FormContext = JSON.parse(freshContextJson);

        // Build tool result parts for resubmission
        const toolParts = this.buildToolResultParts(
          result.clientToolCalls,
          toolResults,
        );

        // Resubmit with tool results as assistant message
        result = await this.callChatApi(freshContext, {
          id: result.messageId ?? `voice-tool-${Date.now()}`,
          role: "assistant",
          parts: toolParts,
        });

        allTextChunks.push(...result.textChunks);
      }

      // Return stream with all accumulated text for TTS
      console.log(`${LOG_PREFIX} Returning final stream`, {
        totalIterations: iteration,
        totalTextChunks: allTextChunks.length,
        totalTextLength: allTextChunks.reduce((acc, t) => acc + t.length, 0),
        totalTimeMs: Date.now() - startTime,
      });

      return this.createTextStream(allTextChunks);
    } catch (error) {
      console.error(`${LOG_PREFIX} Error in llmNode`, {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });

      // Return error message as stream for TTS
      return new ReadableStream({
        start(controller) {
          controller.enqueue(
            "I apologize, but I encountered an error processing your request. Please try again.",
          );
          controller.close();
        },
      });
    }
  }

  /**
   * Call the formsurf /api/chat endpoint and parse the SSE stream.
   */
  private async callChatApi(
    formContext: FormContext,
    message: ChatMessage,
  ): Promise<StreamResult> {
    const apiUrl = `${FORMSURF_API_URL}/api/chat`;
    console.log(`${LOG_PREFIX} Calling formsurf API`, {
      url: apiUrl,
      messageRole: message.role,
    });

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: this.conversationId,
        message,
        formId: formContext.formId,
        fieldState: formContext.fieldState,
        locale: formContext.locale,
      }),
    });

    console.log(`${LOG_PREFIX} API response`, {
      status: response.status,
      ok: response.ok,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`${LOG_PREFIX} API error:`, errorText);
      throw new Error(`API error: ${response.status} - ${errorText}`);
    }

    if (!response.body) {
      throw new Error("No response body from API");
    }

    return this.parseSSEStream(
      response.body as unknown as ReadableStream<Uint8Array>,
    );
  }

  /**
   * Parse an SSE stream from toUIMessageStreamResponse into a StreamResult.
   *
   * The SSE format is `data: {json}\n\n` lines, ending with `data: [DONE]\n\n`.
   */
  private async parseSSEStream(
    body: ReadableStream<Uint8Array>,
  ): Promise<StreamResult> {
    const decoder = new TextDecoder();
    const reader = body.getReader();
    let buffer = "";

    const textChunks: string[] = [];
    const pendingTools = new Map<string, PendingToolCall>();
    const executedToolCallIds = new Set<string>();
    let messageId: string | null = null;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // Process complete SSE events (separated by double newlines)
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const part of parts) {
          for (const line of part.split("\n")) {
            if (!line.startsWith("data: ")) continue;

            const data = line.slice("data: ".length);

            // End of stream marker
            if (data === "[DONE]") continue;

            try {
              const event: SSEEvent = JSON.parse(data);

              if (event.type === "start" && "messageId" in event) {
                messageId = event.messageId ?? null;
              } else if (
                event.type === "text-delta" &&
                "delta" in event &&
                event.delta
              ) {
                textChunks.push(event.delta);
              } else if (
                event.type === "tool-input-available" &&
                "toolCallId" in event
              ) {
                pendingTools.set(event.toolCallId, {
                  name: event.toolName,
                  arguments: event.input,
                  toolCallId: event.toolCallId,
                });
              } else if (
                event.type === "tool-output-available" &&
                "toolCallId" in event
              ) {
                // Server-side tool executed — mark so we don't forward to client
                executedToolCallIds.add(event.toolCallId);
              }
            } catch (parseError) {
              console.error(
                `${LOG_PREFIX} Failed to parse SSE data:`,
                data.slice(0, 200),
                parseError,
              );
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    // Client tools = those without server-side results
    const clientToolCalls = Array.from(pendingTools.values()).filter(
      (tc) => !executedToolCallIds.has(tc.toolCallId),
    );

    console.log(`${LOG_PREFIX} SSE stream parsed`, {
      textChunks: textChunks.length,
      totalToolCalls: pendingTools.size,
      clientToolCalls: clientToolCalls.length,
      serverToolCalls: executedToolCallIds.size,
      messageId,
    });

    return { textChunks, clientToolCalls, messageId };
  }

  /**
   * Execute client-side tools via RPC and collect results.
   */
  private async executeClientTools(
    toolCalls: PendingToolCall[],
  ): Promise<ToolResult[]> {
    const results: ToolResult[] = [];

    // Execute tools in parallel for better performance
    const promises = toolCalls.map(async (toolCall) => {
      console.log(`${LOG_PREFIX} Executing client tool`, {
        tool: toolCall.name,
        args: toolCall.arguments,
        toolCallId: toolCall.toolCallId,
      });

      try {
        const rpcResult = await callFrontendRpc(
          toolCall.name,
          toolCall.arguments,
        );
        console.log(`${LOG_PREFIX} Tool executed successfully`, {
          tool: toolCall.name,
          toolCallId: toolCall.toolCallId,
          result: rpcResult.slice(0, 100),
        });

        return {
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.name,
          result: rpcResult,
          success: true,
        };
      } catch (rpcError) {
        console.error(`${LOG_PREFIX} Tool execution failed`, {
          tool: toolCall.name,
          toolCallId: toolCall.toolCallId,
          error:
            rpcError instanceof Error ? rpcError.message : String(rpcError),
        });

        return {
          toolCallId: toolCall.toolCallId,
          toolName: toolCall.name,
          result: `Error: ${rpcError instanceof Error ? rpcError.message : "Unknown error"}`,
          success: false,
        };
      }
    });

    const settledResults = await Promise.all(promises);
    results.push(...settledResults);

    return results;
  }

  /**
   * Build ToolUIPart format parts for resubmission with tool results.
   */
  private buildToolResultParts(
    toolCalls: PendingToolCall[],
    toolResults: ToolResult[],
  ): ChatMessage["parts"] {
    const resultMap = new Map(toolResults.map((tr) => [tr.toolCallId, tr]));

    return toolCalls.map((tc) => {
      const result = resultMap.get(tc.toolCallId);
      return {
        type: `tool-${tc.name}` as const,
        toolCallId: tc.toolCallId,
        state: "output-available" as const,
        input: tc.arguments,
        output: result?.result ?? null,
      };
    });
  }

  /**
   * Create a simple text stream from accumulated chunks.
   */
  private createTextStream(textChunks: string[]): ReadableStream<string> {
    let index = 0;
    return new ReadableStream({
      pull(controller) {
        if (index < textChunks.length) {
          controller.enqueue(textChunks[index]);
          index++;
        } else {
          controller.close();
        }
      },
    });
  }
}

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

    // Voice AI pipeline configuration
    // - STT and TTS are handled locally
    // - LLM is proxied to formsurf /api/chat via llmNode() override
    const session = new voice.AgentSession({
      // Speech-to-text (STT) - OpenAI Whisper
      // Requires OPENAI_API_KEY environment variable
      // Language is derived from participant metadata locale
      // Model configurable via STT_MODEL env var (default: whisper-1)
      stt: new openai.STT({
        model: STT_MODEL,
        language,
      }),

      // LLM placeholder - actual inference is handled by llmNode() override
      // which proxies to formsurf /api/chat for consistent behavior
      // Model configurable via LLM_FALLBACK_MODEL env var (not used due to override)
      llm: new openai.LLM({
        model: LLM_FALLBACK_MODEL,
      }),

      // Text-to-speech (TTS) - ElevenLabs
      // Requires ELEVEN_API_KEY environment variable
      // Model and voice configurable via TTS_MODEL, TTS_VOICE_ID, TTS_VOICE_NAME env vars
      tts: new elevenlabs.TTS({
        language,
        voiceId: TTS_VOICE_ID,
        model: TTS_MODEL,
      }),

      // VAD (Voice Activity Detection) - Silero VAD
      // biome-ignore lint/style/noNonNullAssertion: idk.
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

    // Start the session with our custom FormAssistant that proxies to formsurf API
    console.log(`${LOG_PREFIX} Starting voice session...`);
    await session.start({
      agent: new FormAssistant(participantMetadata),
      room: ctx.room,
    });

    console.log(`${LOG_PREFIX} Voice session started, ready for interaction`);
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
