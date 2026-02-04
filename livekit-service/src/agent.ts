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
 * Formsurf API URL for the voice chat endpoint.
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
 * NDJSON stream chunk types from /api/chat/voice.
 *
 * Tool execution is determined dynamically:
 * - If tool_call is followed by tool_result (same toolCallId), it was executed server-side
 * - If tool_call has no matching tool_result, it's a client-side tool to be forwarded via RPC
 */
type VoiceStreamChunk =
  | { type: "text"; content: string }
  | {
      type: "tool_call";
      name: string;
      arguments: Record<string, unknown>;
      toolCallId: string;
    }
  | {
      type: "tool_result";
      toolCallId: string;
      toolName: string;
      result: unknown;
    }
  | { type: "error"; message: string; code?: string }
  | {
      type: "done";
      totalTextLength: number;
      clientToolCount: number;
      serverToolCount: number;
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
 * Result of collecting API response chunks.
 */
type CollectedApiResponse = {
  textChunks: string[];
  clientToolCalls: PendingToolCall[];
  serverToolResults: Array<{
    toolCallId: string;
    toolName: string;
    result: unknown;
  }>;
  totalTextLength: number;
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
 * Message format for API resubmission with tool results.
 * Supports both simple text messages and full UIMessage format with parts.
 *
 * Tool parts use the ToolUIPart format:
 * - type: 'tool-${toolName}' (dynamic based on tool name)
 * - state: indicates if output is available
 * - input: tool call arguments
 * - output: tool execution result (when state is 'output-available')
 */
type ApiMessage =
  | { role: "user" | "assistant" | "system"; content: string }
  | {
      id: string;
      role: "user" | "assistant" | "system";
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
 * Form Assistant - Voice AI agent that proxies to formsurf's /api/chat/voice.
 *
 * Instead of defining tools locally, this agent overrides llmNode() to call
 * the formsurf API, ensuring identical AI logic between text and voice modes.
 *
 * The agent:
 * 1. Fetches form context from frontend via RPC
 * 2. Calls formsurf /api/chat/voice with conversation + context
 * 3. Streams text responses for TTS
 * 4. Forwards tool calls to frontend via RPC
 */
class FormAssistant extends voice.Agent {
  /** Metadata from the participant (form context) */
  // biome-ignore lint/correctness/noUnusedPrivateClassMembers: boilerplate.
  private metadata: ParticipantMetadata | null;

  constructor(metadata: ParticipantMetadata | null = null) {
    // Minimal instructions - the API provides the full system prompt
    super({
      instructions: "Voice assistant for form interactions.",
    });

    this.metadata = metadata;
  }

  /**
   * Override llmNode to proxy requests to formsurf's /api/chat/voice endpoint.
   *
   * This replaces the default LLM behavior with an API call that:
   * - Uses the same AI logic as the text chat
   * - Has access to all tools (editFields, highlightFields, navigateForm, searchKnowledge)
   * - Receives full form context and field metadata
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

    // Extract messages from chatCtx.items (filter for ChatMessage type)
    const chatMessages = chatCtx.items.filter(
      (item): item is llm.ChatMessage => item.type === "message",
    );

    console.log(`${LOG_PREFIX} llmNode called`, {
      messageCount: chatMessages.length,
      lastMessage: chatMessages.at(-1)?.textContent?.slice(0, 100),
    });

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

      // 2. Convert chatCtx items to API message format (only ChatMessage items)
      let messages: ApiMessage[] = chatMessages.map((m) => ({
        role: m.role as "user" | "assistant" | "system",
        content: m.textContent ?? "",
      }));

      // 3. Iterative loop: call API, execute client tools, resubmit until done
      // The AI SDK's stepCountIs() in formsurf controls the max iterations
      const allTextChunks: string[] = [];
      let iteration = 0;

      while (true) {
        iteration++;
        console.log(`${LOG_PREFIX} Iteration ${String(iteration)}`);

        // Call API and collect response
        const apiResponse = await this.callApiAndCollect(
          formContext,
          messages,
          startTime,
        );

        // Accumulate text chunks for TTS
        allTextChunks.push(...apiResponse.textChunks);

        // If no client-side tool calls, the AI is done
        if (apiResponse.clientToolCalls.length === 0) {
          console.log(
            `${LOG_PREFIX} No client tool calls, conversation complete`,
            {
              iteration,
              totalTextChunks: allTextChunks.length,
            },
          );
          break;
        }

        // Execute client tools via RPC and collect results
        console.log(
          `${LOG_PREFIX} Executing ${String(apiResponse.clientToolCalls.length)} client tools...`,
        );
        const toolResults = await this.executeClientTools(
          apiResponse.clientToolCalls,
        );

        // Append tool calls and results to messages for resubmission
        messages = this.appendToolResultsToMessages(
          messages,
          apiResponse.clientToolCalls,
          toolResults,
        );

        console.log(`${LOG_PREFIX} Resubmitting with tool results`, {
          messageCount: messages.length,
          toolResultCount: toolResults.length,
        });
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
   * Call the formsurf API and collect the response.
   * Returns text chunks and separates client vs server tool calls.
   */
  private async callApiAndCollect(
    formContext: FormContext,
    messages: ApiMessage[],
    startTime: number,
  ): Promise<CollectedApiResponse> {
    const apiUrl = `${FORMSURF_API_URL}/api/chat/voice`;
    console.log(`${LOG_PREFIX} Calling formsurf API`, {
      url: apiUrl,
      messageCount: messages.length,
    });

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        formId: formContext.formId,
        locale: formContext.locale,
        fieldState: formContext.fieldState,
        messages,
      }),
    });

    const fetchTime = Date.now() - startTime;
    console.log(`${LOG_PREFIX} API response`, {
      status: response.status,
      ok: response.ok,
      fetchTimeMs: fetchTime,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`${LOG_PREFIX} API error:`, errorText);
      throw new Error(`API error: ${response.status} - ${errorText}`);
    }

    if (!response.body) {
      throw new Error("No response body from API");
    }

    // Collect the stream into structured response
    return this.collectStreamResponse(
      response.body as unknown as ReadableStream<Uint8Array>,
    );
  }

  /**
   * Collect NDJSON stream into structured response.
   */
  private async collectStreamResponse(
    body: ReadableStream<Uint8Array>,
  ): Promise<CollectedApiResponse> {
    const decoder = new TextDecoder();
    const reader = body.getReader();
    let buffer = "";

    const textChunks: string[] = [];
    const toolCalls = new Map<string, PendingToolCall>();
    const executedToolCallIds = new Set<string>();
    const serverToolResults: Array<{
      toolCallId: string;
      toolName: string;
      result: unknown;
    }> = [];

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;

          try {
            const chunk: VoiceStreamChunk = JSON.parse(line.trim());

            if (chunk.type === "text") {
              textChunks.push(chunk.content);
            } else if (chunk.type === "tool_call") {
              toolCalls.set(chunk.toolCallId, {
                name: chunk.name,
                arguments: chunk.arguments,
                toolCallId: chunk.toolCallId,
              });
            } else if (chunk.type === "tool_result") {
              executedToolCallIds.add(chunk.toolCallId);
              serverToolResults.push({
                toolCallId: chunk.toolCallId,
                toolName: chunk.toolName,
                result: chunk.result,
              });
            }
          } catch (parseError) {
            console.error(
              `${LOG_PREFIX} Failed to parse chunk:`,
              line,
              parseError,
            );
          }
        }
      }

      // Process remaining buffer
      if (buffer.trim()) {
        try {
          const chunk: VoiceStreamChunk = JSON.parse(buffer.trim());
          if (chunk.type === "text") {
            textChunks.push(chunk.content);
          }
        } catch {
          // Ignore incomplete final chunk
        }
      }
    } finally {
      reader.releaseLock();
    }

    // Filter client-side tool calls (those without server-side results)
    const clientToolCalls = Array.from(toolCalls.values()).filter(
      (tc) => !executedToolCallIds.has(tc.toolCallId),
    );

    console.log(`${LOG_PREFIX} Stream collected`, {
      textChunks: textChunks.length,
      totalToolCalls: toolCalls.size,
      clientToolCalls: clientToolCalls.length,
      serverToolCalls: executedToolCallIds.size,
    });

    return {
      textChunks,
      clientToolCalls,
      serverToolResults,
      totalTextLength: textChunks.reduce((acc, t) => acc + t.length, 0),
    };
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
   * Append tool calls and results to messages for API resubmission.
   *
   * Uses the UIMessage ToolUIPart format:
   * - type: 'tool-${toolName}' (e.g., 'tool-editField')
   * - state: 'output-available' (indicates result is present)
   * - input: the tool call arguments
   * - output: the tool execution result
   */
  private appendToolResultsToMessages(
    messages: ApiMessage[],
    toolCalls: PendingToolCall[],
    toolResults: ToolResult[],
  ): ApiMessage[] {
    // Generate a unique message ID
    const messageId = `voice-tool-${Date.now()}`;

    // Create a map of tool results by toolCallId for quick lookup
    const resultMap = new Map(toolResults.map((tr) => [tr.toolCallId, tr]));

    // Create ToolUIPart format parts that combine tool call and result
    // Format: type is 'tool-${toolName}', includes both input and output
    const toolParts = toolCalls.map((tc) => {
      const result = resultMap.get(tc.toolCallId);
      return {
        type: `tool-${tc.name}` as const,
        toolCallId: tc.toolCallId,
        state: "output-available" as const,
        input: tc.arguments,
        output: result?.result ?? null,
      };
    });

    const assistantMessage: ApiMessage = {
      id: messageId,
      role: "assistant",
      parts: toolParts,
    };

    return [...messages, assistantMessage];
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
    // - LLM is proxied to formsurf /api/chat/voice via llmNode() override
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
      // which proxies to formsurf /api/chat/voice for consistent behavior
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
