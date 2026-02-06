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

import { convertToModelMessages } from "ai";
import { Effect } from "effect";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing } from "@/i18n/routing";
import { mergeToolOutputs } from "@/lib/ai/merge-tool-outputs";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  AIError,
  type GuardrailError,
  type NotFoundError,
  SchemaError,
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
  /** Conversation ID for context management */
  id: z.string().uuid().optional(),
});

type VoiceChatRequest = z.infer<typeof VoiceChatRequestSchema>;

/**
 * Convert voice messages to UIMessage format for AI SDK.
 * Handles both simple text messages and full messages with parts.
 */
function convertVoiceMessagesToUIMessages(
  messages: VoiceChatRequest["messages"],
): FormSurfUIMessage[] {
  return messages.map((msg, index) => {
    // Check if it's a full message with parts
    if ("parts" in msg && "id" in msg) {
      return msg as FormSurfUIMessage;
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
    const {
      id: conversationId,
      conversation,
      isNew,
    } = yield* conversationService
      .loadOrCreate(body.id, body.formId)
      .pipe(Effect.withSpan("voice.loadConversation"));

    yield* Effect.logDebug("Conversation loaded", {
      conversationId,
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
      yield* conversationService
        .replaceMessages(conversationId, budgetResult.messages)
        .pipe(
          Effect.tap(() =>
            Effect.logDebug("Truncated messages persisted", {
              conversationId,
              messageCount: budgetResult.messages.length,
            }),
          ),
          // Don't fail the request if truncation persistence fails
          Effect.catchAll((e) =>
            Effect.logWarning("Failed to persist truncated messages", {
              error: String(e),
              conversationId,
            }),
          ),
        );
    }

    // Combine budgeted history with new message, merging tool outputs if needed
    // When voice agent sends an assistant message with tool outputs, merge with stored version
    const mergeResult = newUserMessage
      ? mergeToolOutputs(budgetResult.messages, newUserMessage)
      : {
          messages: budgetResult.messages,
          mergedMessage: null,
          mergedIndex: null,
        };

    const isContinuation = mergeResult.mergedMessage !== null;

    // If we merged tool outputs into an existing message, persist immediately
    // This updates the stored message with outputs before AI continues
    if (mergeResult.mergedMessage !== null) {
      yield* conversationService
        .replaceMessages(conversationId, mergeResult.messages)
        .pipe(
          Effect.tap(() =>
            Effect.logDebug("Merged tool outputs persisted (voice)", {
              conversationId,
              mergedMessageId: mergeResult.mergedMessage?.id,
            }),
          ),
          Effect.withSpan("voice.persistMergedToolOutputs"),
        );
    }

    // For continuations, mergeResult.messages already contains the merged message
    // For normal requests, append the new user message
    const finalMessages = isContinuation
      ? mergeResult.messages
      : newUserMessage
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
        isContinuation,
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

    // Create voice-optimized stream with message persistence
    const voiceStream = createVoiceStream(
      result.fullStream,
      (name, args) => {
        trackedToolCalls.push({ name, args });
      },
      // onFinish callback for message persistence
      async ({ text }) => {
        // Build the completed messages array for persistStreamResult
        // This mirrors how the text endpoint works with toUIMessageStreamResponse
        let completedMessages: FormSurfUIMessage[];

        if (isContinuation) {
          // Continuation: the AI added text to the existing assistant message
          // Clone mergeResult.messages and update the last message with text
          completedMessages = [...mergeResult.messages];
          const lastMsg = completedMessages[completedMessages.length - 1];
          if (lastMsg && text) {
            completedMessages[completedMessages.length - 1] = {
              ...lastMsg,
              parts: [...lastMsg.parts, { type: "text" as const, text }],
            };
          }
        } else {
          // Normal flow: append user message + new assistant response
          completedMessages = [...budgetResult.messages];
          if (newUserMessage) {
            completedMessages.push(newUserMessage);
          }
          if (text) {
            completedMessages.push({
              id: `voice-assistant-${Date.now()}`,
              role: "assistant",
              parts: [{ type: "text" as const, text }],
            });
          }
        }

        await appRuntime.runPromise(
          conversationService
            .persistStreamResult(
              conversationId,
              completedMessages,
              budgetResult.messages.length,
              { isContinuation },
            )
            .pipe(
              Effect.withSpan("voice.persistStreamResult"),
              Effect.catchAll((e) =>
                Effect.logWarning("Failed to persist voice stream result", {
                  error: String(e),
                  conversationId,
                }),
              ),
            ),
        );
      },
    );

    yield* Effect.logInfo("Voice stream created").pipe(
      Effect.annotateLogs({
        formId: body.formId,
      }),
    );

    return new Response(voiceStream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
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
      StorageError: (e: StorageError) =>
        Effect.logError("Storage service error", {
          operation: e.operation,
          key: e.key,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              { error: "Storage service unavailable", code: "STORAGE_ERROR" },
              { status: 503 },
            ),
          ),
        ),
      GuardrailError: (e: GuardrailError) =>
        Effect.logError("Guardrail error", {
          type: e.type,
          guardrail: e.guardrail,
          message: e.message,
        }).pipe(
          Effect.as(
            Response.json(
              {
                error: "Request blocked by safety guardrail",
                code: "GUARDRAIL_ERROR",
              },
              { status: 400 },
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
