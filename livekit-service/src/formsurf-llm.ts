import {
  type APIConnectOptions,
  DEFAULT_API_CONNECT_OPTIONS,
  getJobContext,
  llm,
} from "@livekit/agents";
import { parseJsonEventStream, uiMessageChunkSchema } from "ai";

// =============================================================================
// Configuration
// =============================================================================

const LOG_PREFIX = "[FormsurfLLM]";

// =============================================================================
// Types
// =============================================================================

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
 * Parsed result from consuming one SSE stream.
 * Text chunks are pushed as ChatChunks to the queue,
 * so only tool calls and message metadata are returned.
 */
type StreamResult = {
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
type ChatApiMessage = {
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
// Options
// =============================================================================

type FormsurfLLMOptions = {
  apiUrl: string;
  conversationId: string;
};

// =============================================================================
// RPC Helpers
// =============================================================================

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

  // biome-ignore lint/style/noNonNullAssertion: localParticipant is always set in agent context.
  const response = await ctx.room.localParticipant!.performRpc({
    destinationIdentity: participant.identity,
    method,
    payload: JSON.stringify(payload),
    responseTimeout: 10000,
  });

  return response;
}

// =============================================================================
// FormsurfLLM
// =============================================================================

/**
 * Custom LLM that proxies to formsurf's /api/chat endpoint.
 *
 * Instead of calling an LLM provider directly, this sends requests to
 * formsurf which handles AI logic, tools, and system prompts — ensuring
 * identical behavior between text and voice modes.
 */
export class FormsurfLLM extends llm.LLM {
  private apiUrl: string;
  private conversationId: string;

  constructor({ apiUrl, conversationId }: FormsurfLLMOptions) {
    super();
    this.apiUrl = apiUrl;
    this.conversationId = conversationId;
  }

  label(): string {
    return "formsurf.LLM";
  }

  override get model(): string {
    return "formsurf-proxy";
  }

  chat({
    chatCtx,
    toolCtx,
    connOptions = DEFAULT_API_CONNECT_OPTIONS,
  }: {
    chatCtx: llm.ChatContext;
    toolCtx?: llm.ToolContext;
    connOptions?: APIConnectOptions;
    parallelToolCalls?: boolean;
    toolChoice?: llm.ToolChoice;
    extraKwargs?: Record<string, unknown>;
  }): FormsurfLLMStream {
    return new FormsurfLLMStream(this, {
      chatCtx,
      ...(toolCtx !== undefined && { toolCtx }),
      connOptions,
      apiUrl: this.apiUrl,
      conversationId: this.conversationId,
    });
  }
}

// =============================================================================
// FormsurfLLMStream
// =============================================================================

type FormsurfLLMStreamOptions = {
  chatCtx: llm.ChatContext;
  toolCtx?: llm.ToolContext;
  connOptions: APIConnectOptions;
  apiUrl: string;
  conversationId: string;
};

/**
 * LLMStream implementation that streams from formsurf's /api/chat SSE endpoint.
 *
 * The run() method:
 * 1. Extracts the last user message from chatCtx
 * 2. Gets form context via RPC from the frontend
 * 3. POSTs to /api/chat and parses the SSE stream
 * 4. Pushes ChatChunk objects to the queue for each text-delta
 * 5. Handles client-side tool calls via RPC, resubmitting until done
 */
class FormsurfLLMStream extends llm.LLMStream {
  private apiUrl: string;
  private conversationId: string;

  constructor(llmInstance: FormsurfLLM, options: FormsurfLLMStreamOptions) {
    super(llmInstance, {
      chatCtx: options.chatCtx,
      ...(options.toolCtx !== undefined && { toolCtx: options.toolCtx }),
      connOptions: options.connOptions,
    });
    this.apiUrl = options.apiUrl;
    this.conversationId = options.conversationId;
  }

  protected async run(): Promise<void> {
    const streamId = `formsurf-${Date.now()}`;

    // Extract the last user message from chatCtx
    const chatMessages = this.chatCtx.items.filter(
      (item): item is llm.ChatMessage => item.type === "message",
    );
    const lastMessage = chatMessages.at(-1);

    if (!lastMessage?.textContent) {
      console.warn(`${LOG_PREFIX} No last message text content`);
      return;
    }

    console.log(`${LOG_PREFIX} run() called`, {
      messageCount: chatMessages.length,
      lastMessage: lastMessage.textContent.slice(0, 100),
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

      // 2. First call: user message — text-deltas push ChatChunks to queue
      let result = await this.callChatApi(streamId, formContext, {
        id: `voice-msg-${Date.now()}`,
        role: "user",
        parts: [{ type: "text", text: lastMessage.textContent }],
      });

      // 3. Loop only for client tool calls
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
        const toolParts = buildToolResultParts(
          result.clientToolCalls,
          toolResults,
        );

        // Resubmit with tool results — continuation text streams as ChatChunks
        result = await this.callChatApi(streamId, freshContext, {
          id: result.messageId ?? `voice-tool-${Date.now()}`,
          role: "assistant",
          parts: toolParts,
        });
      }

      console.log(`${LOG_PREFIX} Stream complete`, {
        totalIterations: iteration,
      });
    } catch (error) {
      // Surface the underlying error to logs — empty `{}` rejections in the
      // framework happen because pino doesn't apply the Error serializer to
      // a key named `error`.
      console.error(`${LOG_PREFIX} Stream error in run():`, error);

      // Push friendly error message for TTS
      this.queue.put({
        id: "error",
        delta: {
          role: "assistant",
          content:
            "I apologize, but I encountered an error processing your request. Please try again.",
        },
      });

      // Do NOT re-throw: the framework wraps run() in an unawaited background
      // promise (`startSoon(() => this.mainTask().finally(close))` in
      // @livekit/agents/dist/llm/llm.js). Re-throwing here becomes an
      // unhandled rejection and leaves the worker hanging until SIGTERM.
    }
  }

  /**
   * Call the formsurf /api/chat endpoint and parse the SSE stream.
   * Text-delta chunks are pushed as ChatChunks to the queue.
   */
  private async callChatApi(
    streamId: string,
    formContext: FormContext,
    message: ChatApiMessage,
  ): Promise<StreamResult> {
    const apiUrl = `${this.apiUrl}/api/chat`;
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
      signal: this.abortController.signal,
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
      streamId,
      response.body as unknown as ReadableStream<Uint8Array>,
    );
  }

  /**
   * Parse an SSE stream, pushing text-deltas as ChatChunk objects to the queue.
   *
   * Uses the AI SDK's `parseJsonEventStream` which handles:
   * - TextDecoderStream (bytes → text)
   * - EventSourceParserStream (SSE framing, `data:` lines, `\n\n` boundaries)
   * - `[DONE]` sentinel (ignored automatically)
   * - JSON parsing with `uiMessageChunkSchema` validation
   *
   * Text deltas are pushed raw to the LLM queue. Markdown filtering for TTS
   * is handled downstream in `FormAssistant.ttsNode()`, matching the upstream
   * SDK architecture where the LLM stream is tee'd — one branch to TTS
   * (filtered) and one to the transcript (raw).
   */
  private async parseSSEStream(
    streamId: string,
    body: ReadableStream<Uint8Array>,
  ): Promise<StreamResult> {
    const pendingTools = new Map<string, PendingToolCall>();
    const executedToolCallIds = new Set<string>();
    let messageId: string | null = null;

    const chunkStream = parseJsonEventStream({
      stream: body,
      schema: uiMessageChunkSchema,
    });

    for await (const parseResult of chunkStream) {
      if (!parseResult.success) {
        console.error(
          `${LOG_PREFIX} Failed to parse SSE chunk:`,
          parseResult.error,
        );
        continue;
      }
      const chunk = parseResult.value;

      switch (chunk.type) {
        case "start":
          messageId = chunk.messageId ?? null;
          break;
        case "text-delta":
          this.queue.put({
            id: streamId,
            delta: { role: "assistant", content: chunk.delta },
          });
          break;
        case "tool-input-available":
          pendingTools.set(chunk.toolCallId, {
            name: chunk.toolName,
            arguments: chunk.input as Record<string, unknown>,
            toolCallId: chunk.toolCallId,
          });
          break;
        case "tool-output-available":
          executedToolCallIds.add(chunk.toolCallId);
          break;
      }
    }

    // Client tools = those without server-side results
    const clientToolCalls = Array.from(pendingTools.values()).filter(
      (tc) => !executedToolCallIds.has(tc.toolCallId),
    );

    console.log(`${LOG_PREFIX} SSE stream parsed`, {
      totalToolCalls: pendingTools.size,
      clientToolCalls: clientToolCalls.length,
      serverToolCalls: executedToolCallIds.size,
      messageId,
    });

    return { clientToolCalls, messageId };
  }

  /**
   * Execute client-side tools via RPC and collect results.
   */
  private async executeClientTools(
    toolCalls: PendingToolCall[],
  ): Promise<ToolResult[]> {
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

    return Promise.all(promises);
  }
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Build ToolUIPart format parts for resubmission with tool results.
 */
function buildToolResultParts(
  toolCalls: PendingToolCall[],
  toolResults: ToolResult[],
): ChatApiMessage["parts"] {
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
