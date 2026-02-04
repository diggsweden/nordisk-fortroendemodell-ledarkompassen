/**
 * POST /api/chat/voice - Voice-optimized AI chat endpoint for LiveKit voice agent.
 *
 * Returns a newline-delimited JSON stream (NDJSON) with:
 * - Text chunks for TTS: { type: "text", content: "..." }
 * - Tool calls to forward: { type: "tool_call", name: "...", arguments: {...} }
 * - Completion signal: { type: "done" }
 *
 * This endpoint reuses the same AI logic as /api/chat but returns a simpler
 * format that the voice agent can parse and forward to the frontend.
 */

import { convertToModelMessages, type UIMessage } from "ai";
import { Effect } from "effect";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing } from "@/i18n/routing";
import {
  AIError,
  type NotFoundError,
  SchemaError,
  type StateConflictError,
  type StorageError,
  ValidationError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
import { FormService } from "@/lib/effect/services/FormService";
import { FieldStateSchema } from "@/lib/schemas/field-state";

// =============================================================================
// Request Schema - Supports both simple and full message formats
// =============================================================================

/**
 * Simple text message format for initial voice requests.
 */
const SimpleMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
});

/**
 * Text part schema for messages with parts array.
 */
const TextPartSchema = z.object({
  type: z.literal("text"),
  text: z.string(),
});

/**
 * ToolUIPart schema - combines tool call and result in one part.
 * Format: type is 'tool-${toolName}' (e.g., 'tool-editField')
 *
 * The type field starts with 'tool-' prefix, followed by the tool name.
 * This matches the AI SDK's ToolUIPart format.
 */
const ToolUIPartSchema = z.object({
  type: z.string().startsWith("tool-"), // e.g., 'tool-editField', 'tool-highlightField'
  toolCallId: z.string(),
  state: z.enum([
    "input-streaming",
    "input-available",
    "output-available",
    "output-error",
  ]),
  input: z.record(z.string(), z.unknown()).optional(),
  output: z.unknown().optional(),
});

/**
 * Full message format with parts array (compatible with UIMessage).
 * Used when voice agent resubmits with tool results.
 *
 * Note: UIMessage roles are only 'user', 'assistant', 'system' - NOT 'tool'.
 * Tool results are represented as ToolUIPart within assistant messages.
 */
const FullMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(z.union([TextPartSchema, ToolUIPartSchema])),
});

/**
 * Voice messages can be either simple format (initial) or full format (resubmission with tool results).
 */
const VoiceMessageSchema = z.union([SimpleMessageSchema, FullMessageSchema]);

const VoiceChatRequestSchema = z.object({
  formId: z.string().min(1, "formId is required"),
  fieldState: z.record(z.string(), FieldStateSchema),
  messages: z
    .array(VoiceMessageSchema)
    .min(1, "At least one message is required"),
  currentStep: z.number().optional(),
  locale: z.enum(routing.locales),
  /** Server-side conversation ID for context management */
  conversationId: z.string().uuid().optional(),
  /** SHA-256 hash of server-side message state for integrity validation */
  stateHash: z.string().optional(),
});

type VoiceChatRequest = z.infer<typeof VoiceChatRequestSchema>;

/**
 * Convert voice messages to UIMessage format for AI SDK.
 * Handles both simple text messages and full messages with parts.
 */
function convertVoiceMessagesToUIMessages(
  messages: VoiceChatRequest["messages"],
): UIMessage[] {
  return messages.map((msg, index) => {
    // Check if it's a full message with parts
    if ("parts" in msg && "id" in msg) {
      return msg as UIMessage;
    }

    // Simple message - convert to UIMessage format (msg is SimpleMessage after the guard above)
    return {
      id: `voice-msg-${String(index)}`,
      role: msg.role,
      parts: [{ type: "text" as const, text: msg.content }],
    };
  });
}

// =============================================================================
// Response Types (NDJSON stream)
// =============================================================================

/**
 * NDJSON stream chunk types.
 *
 * Tool execution is determined by the presence of tool_result:
 * - If tool_call is followed by tool_result (same toolCallId), it was executed server-side
 * - If tool_call has no matching tool_result, it's a client-side tool to be forwarded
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

// =============================================================================
// Request Parsing
// =============================================================================

const parseRequestBody = (
  request: Request,
): Effect.Effect<VoiceChatRequest, ValidationError | SchemaError> =>
  Effect.gen(function* () {
    const json: unknown = yield* Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: () =>
        new ValidationError({
          field: "body",
          message: "Invalid JSON in request body",
        }),
    });

    const result = VoiceChatRequestSchema.safeParse(json);

    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: "VoiceChatRequest",
        message: "Invalid request body",
        issues,
      });
    }

    return result.data;
  });

// =============================================================================
// Stream Builder
// =============================================================================

/**
 * Create a ReadableStream that emits NDJSON chunks from the AI response.
 */
function createVoiceStream(
  aiStream: AsyncIterable<unknown>,
  onToolCall: (
    name: string,
    args: Record<string, unknown>,
    toolCallId: string,
  ) => void,
  onFinish?: (result: {
    text: string;
    toolCalls: Array<{
      name: string;
      args: Record<string, unknown>;
      toolCallId: string;
    }>;
  }) => void | Promise<void>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  let totalTextLength = 0;
  let partCount = 0;
  // Accumulate full text for message persistence
  let accumulatedText = "";

  // Track tool calls and which ones received results (server-side executed)
  const toolCalls = new Map<
    string,
    { name: string; args: Record<string, unknown> }
  >();
  const executedToolCallIds = new Set<string>();

  const writeChunk = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    chunk: VoiceStreamChunk,
  ) => {
    const encoded = encoder.encode(`${JSON.stringify(chunk)}\n`);
    controller.enqueue(encoded);
  };

  return new ReadableStream({
    async start(controller) {
      try {
        for await (const part of aiStream) {
          // Type guard for different stream parts from AI SDK v6 fullStream
          // See: https://sdk.vercel.ai/docs/reference/ai-sdk-core/stream-text
          const typedPart = part as {
            type: string;
            text?: string; // For type: 'text' / 'text-delta'
            toolCallId?: string; // For type: 'tool-call'
            toolName?: string; // For type: 'tool-call'
            input?: Record<string, unknown>; // For type: 'tool-call' (v6 uses 'input', not 'args')
            error?: unknown; // For type: 'error'
          };

          partCount++;

          // Log first few parts and part types for debugging
          if (partCount <= 5) {
            console.log(`[VoiceAPI] Stream part #${String(partCount)}`, {
              type: typedPart.type,
              hasText: !!typedPart.text,
              hasToolName: !!typedPart.toolName,
            });
          }

          if (
            (typedPart.type === "text" || typedPart.type === "text-delta") &&
            typedPart.text
          ) {
            // Text chunk for TTS
            // AI SDK may send 'text' or 'text-delta' depending on version/context
            totalTextLength += typedPart.text.length;
            accumulatedText += typedPart.text;
            writeChunk(controller, {
              type: "text",
              content: typedPart.text,
            });
          } else if (typedPart.type === "tool-call" && typedPart.toolName) {
            // Emit all tool calls - the voice agent will use tool_result events
            // to determine which were executed server-side vs client-side
            const toolCallId =
              typedPart.toolCallId ?? `tool-${String(toolCalls.size + 1)}`;
            const args = typedPart.input ?? {};

            // Track this tool call
            toolCalls.set(toolCallId, { name: typedPart.toolName, args });

            // Emit the tool call
            writeChunk(controller, {
              type: "tool_call",
              name: typedPart.toolName,
              arguments: args,
              toolCallId,
            });
            onToolCall(typedPart.toolName, args, toolCallId);
          } else if (typedPart.type === "tool-result" && typedPart.toolCallId) {
            // Tool was executed server-side - emit result so voice agent knows
            // not to forward this tool call to the client
            executedToolCallIds.add(typedPart.toolCallId);

            writeChunk(controller, {
              type: "tool_result",
              toolCallId: typedPart.toolCallId,
              toolName:
                (typedPart as { toolName?: string }).toolName ?? "unknown",
              result: (typedPart as { result?: unknown }).result,
            });

            console.log(`[VoiceAPI] Server-side tool executed`, {
              tool: (typedPart as { toolName?: string }).toolName,
              toolCallId: typedPart.toolCallId,
            });
          } else if (
            typedPart.type === "error" &&
            typedPart.error !== undefined
          ) {
            // Forward errors to client for display
            const errorMessage =
              typedPart.error instanceof Error
                ? typedPart.error.message
                : typeof typedPart.error === "string"
                  ? typedPart.error
                  : JSON.stringify(typedPart.error);
            console.error("[VoiceAPI] Stream error", { error: errorMessage });
            writeChunk(controller, {
              type: "error",
              message: errorMessage,
              code: "STREAM_ERROR",
            });
          }
          // Ignore other stream parts (start, finish, start-step, finish-step, reasoning, etc.)
        }

        // Calculate client vs server tool counts
        const serverToolCount = executedToolCallIds.size;
        const clientToolCount = toolCalls.size - serverToolCount;

        console.log(`[VoiceAPI] Stream finished`, {
          totalParts: partCount,
          totalTextLength,
          totalToolCalls: toolCalls.size,
          serverToolCount,
          clientToolCount,
        });

        // Send completion signal
        writeChunk(controller, {
          type: "done",
          totalTextLength,
          clientToolCount,
          serverToolCount,
        });

        // Call onFinish callback with accumulated data for message persistence
        if (onFinish) {
          const toolCallsArray = Array.from(toolCalls.entries()).map(
            ([toolCallId, { name, args }]) => ({ name, args, toolCallId }),
          );
          try {
            await onFinish({
              text: accumulatedText,
              toolCalls: toolCallsArray,
            });
          } catch (finishError) {
            console.error("[VoiceAPI] onFinish callback error:", finishError);
          }
        }

        controller.close();
      } catch (error) {
        console.error("[VoiceAPI] Stream error:", error);
        controller.error(error);
      }
    },
  });
}

// =============================================================================
// Request Handler
// =============================================================================

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    // Parse request
    const body = yield* parseRequestBody(request).pipe(
      Effect.withSpan("voice.parseRequest"),
    );

    yield* Effect.logInfo("Voice chat request received").pipe(
      Effect.annotateLogs({
        formId: body.formId,
        locale: body.locale ?? "default",
        messageCount: body.messages.length,
      }),
    );

    // Load or create conversation for server-side state management
    const conversationService = yield* ConversationService;
    const { conversation, isNew } = yield* conversationService
      .loadOrCreate(body.conversationId, body.formId, body.stateHash)
      .pipe(
        Effect.withSpan("voice.loadConversation"),
        // Fall back to stateless mode if storage unavailable
        Effect.catchTag("StorageError", (e: StorageError) =>
          Effect.logWarning("Storage unavailable, using stateless mode", {
            error: e.message,
          }).pipe(
            Effect.as({
              conversation: {
                conversationId: crypto.randomUUID(),
                formId: body.formId,
                messages: [],
                stateHash: "",
                lastCitationIndex: -1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
              isNew: true,
            }),
          ),
        ),
      );

    yield* Effect.logDebug("Conversation loaded", {
      conversationId: conversation.conversationId,
      isNew,
      storedMessageCount: conversation.messages.length,
    });

    // Load form
    const form = yield* FormService.getById(body.formId, body.locale).pipe(
      Effect.withSpan("voice.loadForm", {
        attributes: { formId: body.formId },
      }),
    );

    // Build system prompt with full context
    const systemPrompt = yield* FormService.buildPromptContext({
      form,
      fieldState: body.fieldState,
      currentStep: body.currentStep,
      locale: body.locale,
    }).pipe(Effect.withSpan("voice.buildPrompt"));

    // Convert voice messages to UIMessage format
    const uiMessages = convertVoiceMessagesToUIMessages(body.messages);

    // Determine which messages to use:
    // - If we have server-side history, use it + new user message
    // - Otherwise, use client-provided messages (backward compatible)
    const newUserMessage = uiMessages.at(-1);
    const messagesToBudget =
      conversation.messages.length > 0 ? conversation.messages : uiMessages;

    // Apply context budget to prevent overflow
    const budgetService = yield* ContextBudgetService;
    const budgetResult = yield* budgetService
      .applyBudget({
        messages: messagesToBudget,
        systemPrompt,
        newMessage: newUserMessage,
        ragTokens: 15000, // Reserve space for RAG
      })
      .pipe(Effect.withSpan("voice.applyBudget"));

    if (budgetResult.wasTruncated) {
      yield* Effect.logInfo("Context truncated due to budget", {
        truncatedCount: budgetResult.truncatedCount,
        totalTokens: budgetResult.totalTokens,
      });

      // Persist truncated messages to storage so next request uses trimmed history
      // Skip if we're in stateless mode (empty stateHash)
      if (conversation.stateHash !== "") {
        yield* conversationService
          .replaceMessages(conversation.conversationId, budgetResult.messages)
          .pipe(
            Effect.tap((newHash) =>
              Effect.logDebug("Truncated messages persisted", {
                conversationId: conversation.conversationId,
                messageCount: budgetResult.messages.length,
                newHash: newHash.slice(0, 16),
              }),
            ),
            // Don't fail the request if truncation persistence fails
            Effect.catchAll((e) =>
              Effect.logWarning("Failed to persist truncated messages", {
                error: String(e),
                conversationId: conversation.conversationId,
              }),
            ),
          );
      }
    }

    // Combine budgeted history with new message
    const finalMessages = newUserMessage
      ? [...budgetResult.messages, newUserMessage]
      : budgetResult.messages;

    const messages = yield* Effect.tryPromise({
      try: () => convertToModelMessages(finalMessages),
      catch: (error) =>
        new AIError({
          message: "Failed to convert messages to model messages",
          cause: error,
        }),
    });

    yield* Effect.logDebug("Voice chat - calling AIService").pipe(
      Effect.annotateLogs({
        formId: body.formId,
        messageCount: messages.length,
        hasToolResults: finalMessages.some((m) =>
          m.parts.some((p: { type: string }) => p.type === "tool-result"),
        ),
      }),
    );

    const aiService = yield* AIService;
    // Create AI stream using AIService (same as text chat)
    const result = yield* aiService
      .streamText({
        messages,
        systemPrompt,
        aiConfig: form.aiConfiguration,
        context: {
          knowledgeCollection: getKnowledgeCollection(form.id),
          locale: body.locale,
          // Pass lastCitationIndex for O(1) citation index lookup (optimization)
          lastCitationIndex: conversation.lastCitationIndex,
        },
      })
      .pipe(Effect.withSpan("voice.streamAI"));

    // Track tool calls for logging
    const trackedToolCalls: Array<{
      name: string;
      args: Record<string, unknown>;
    }> = [];

    // Track conversation state for persistence in onFinish callback
    const conversationId = conversation.conversationId;
    const isStatelessMode = conversation.stateHash === "";

    // Create voice-optimized stream with message persistence
    const voiceStream = createVoiceStream(
      result.fullStream,
      (name, args) => {
        trackedToolCalls.push({ name, args });
      },
      // onFinish callback for message persistence
      async ({ text, toolCalls: streamToolCalls }) => {
        // Skip persistence in stateless mode
        if (isStatelessMode) {
          console.log(
            "[voice.onFinish] Skipping persistence - stateless mode",
            { conversationId },
          );
          return;
        }

        // Build the new messages to append
        const newMessages: UIMessage[] = [];

        // Add the user message if it exists
        if (newUserMessage) {
          newMessages.push(newUserMessage);
        }

        // Build assistant message from accumulated text and tool calls
        const assistantParts: UIMessage["parts"] = [];
        if (text) {
          assistantParts.push({ type: "text" as const, text });
        }
        // Note: Tool calls are part of the assistant's response but
        // we don't include them in persistence as they're handled separately
        // by the voice agent and frontend

        if (assistantParts.length > 0) {
          newMessages.push({
            id: `voice-assistant-${Date.now()}`,
            role: "assistant",
            parts: assistantParts,
          });
        }

        if (newMessages.length === 0) {
          console.log("[voice.onFinish] No messages to persist");
          return;
        }

        console.log("[voice.onFinish] Persisting messages", {
          conversationId,
          newMessagesCount: newMessages.length,
          textLength: text.length,
          toolCallCount: streamToolCalls.length,
        });

        // Run the persistence effect
        const persistEffect = conversationService
          .appendMessages(conversationId, newMessages)
          .pipe(
            Effect.tap((newHash) =>
              Effect.logInfo("Messages persisted after voice streaming", {
                conversationId,
                newMessagesCount: newMessages.length,
                newHash: newHash.slice(0, 16),
              }),
            ),
            Effect.catchAll((e) =>
              Effect.logError(
                "Failed to persist messages after voice streaming",
                {
                  error: String(e),
                  conversationId,
                },
              ),
            ),
          );

        await appRuntime.runPromise(persistEffect);
      },
    );

    yield* Effect.logInfo("Voice stream created").pipe(
      Effect.annotateLogs({
        formId: body.formId,
      }),
    );

    // Return NDJSON stream response with conversation headers
    return new Response(voiceStream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Conversation-Id": conversationId,
        "X-State-Hash": conversation.stateHash,
      },
    });
  }).pipe(
    Effect.withSpan("voice.request", {
      attributes: { method: "POST", path: "/api/chat/voice" },
    }),
    Effect.annotateLogs({ endpoint: "/api/chat/voice" }),
    Effect.catchTags({
      NotFoundError: (e: NotFoundError) =>
        Effect.logWarning("Resource not found", {
          resource: e.resource,
          id: e.id,
        }).pipe(
          Effect.as(
            Response.json(
              { error: `${e.resource} not found: ${e.id}` },
              { status: 404 },
            ),
          ),
        ),
      AIError: (e: AIError) =>
        Effect.logError("AI service error", {
          message: e.message,
          provider: e.provider,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message || "AI service error", provider: e.provider },
              { status: 500 },
            ),
          ),
        ),
      ValidationError: (e: ValidationError) =>
        Effect.logWarning("Validation error", {
          field: e.field,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, field: e.field },
              { status: 400 },
            ),
          ),
        ),
      SchemaError: (e: SchemaError) =>
        Effect.logWarning("Schema validation error", {
          schema: e.schema,
          issues: e.issues,
        }).pipe(
          Effect.as(
            Response.json(
              { error: e.message, issues: e.issues },
              { status: 400 },
            ),
          ),
        ),
      StateConflictError: (e: StateConflictError) =>
        Effect.logWarning("State conflict detected", {
          conversationId: e.conversationId,
          expected: e.expected.slice(0, 16),
          received: e.received.slice(0, 16),
        }).pipe(
          Effect.as(
            Response.json(
              {
                error: "Conversation state conflict. Please refresh and retry.",
                code: "STATE_CONFLICT",
                conversationId: e.conversationId,
              },
              { status: 409 },
            ),
          ),
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected error", { defect: String(defect) }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      ),
    ),
  );
}

// =============================================================================
// Route Handler
// =============================================================================

export async function POST(request: Request): Promise<Response> {
  return appRuntime.runPromise(requestHandler(request));
}
