/**
 * POST /api/chat - AI-assisted form interactions with streaming responses.
 */

import { trace } from "@opentelemetry/api";
import {
  consumeStream,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  safeValidateUIMessages,
  type TextPart,
  toUIMessageStream,
} from "ai";
import { Effect, Runtime, Tracer } from "effect";
import { z } from "zod";
import { getKnowledgeCollection } from "@/forms/types";
import { routing, type SupportedLocale } from "@/i18n/routing";
import type { FormSurfUIMessage } from "@/lib/ai/types";
import {
  type AIError,
  InvalidPayloadError,
  type NotFoundError,
  SchemaError,
} from "@/lib/effect/errors";
import { appRuntime } from "@/lib/effect/runtime";
import { AIService } from "@/lib/effect/services/AIService";
import { ContextBudgetService } from "@/lib/effect/services/ContextBudgetService";
import { ConversationService } from "@/lib/effect/services/ConversationService";
import { FormService } from "@/lib/effect/services/FormService";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { maskPiiDeep, totalMasked } from "@/lib/privacy/pii-masking";
import { FieldStateSchema } from "@/lib/schemas/field-state";

// Request schema - message validation delegated to AI SDK's safeValidateUIMessages
const ChatRequestSchema = z.object({
  /** Conversation ID (client-generated UUID) */
  id: z.uuid(),
  /** Single message: user input OR assistant tool continuation (validated by AI SDK) */
  message: z.unknown(),
  formId: z.string().min(1, "formId is required"),
  fieldState: z.record(z.string(), FieldStateSchema),
  locale: z.enum(routing.locales),
  currentStep: z.number().int().min(1).optional(),
});

// Validated request type with properly typed message
export type ChatRequest = Omit<z.infer<typeof ChatRequestSchema>, "message"> & {
  message: FormSurfUIMessage;
};

const parseRequestBody = (
  request: Request,
): Effect.Effect<ChatRequest, InvalidPayloadError | SchemaError> =>
  Effect.gen(function* () {
    const json: unknown = yield* Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: (error) =>
        new InvalidPayloadError({
          payload: undefined,
          message: "Invalid request body",
          cause: error,
        }),
    });

    const result = ChatRequestSchema.safeParse(json);

    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      return yield* new SchemaError({
        schema: "ChatRequest",
        message: "Invalid request body",
        issues,
      });
    }

    // Validate message using AI SDK's built-in validation
    const messageValidation = yield* Effect.promise(() =>
      safeValidateUIMessages<FormSurfUIMessage>({
        messages: [result.data.message],
      }),
    );

    if (!messageValidation.success) {
      return yield* new SchemaError({
        schema: "UIMessage",
        message: "Invalid message format",
        issues: [{ path: "message", message: messageValidation.error.message }],
      });
    }

    const [validatedMessage] = messageValidation.data;

    return {
      ...result.data,
      message: validatedMessage,
    };
  });

function requestHandler(request: Request) {
  return Effect.gen(function* () {
    const body = yield* parseRequestBody(request).pipe(
      Effect.withSpan("chat.parseRequest"),
    );
    return yield* handleChat(body, request.signal);
  }).pipe(
    // Parse errors → 400
    Effect.catchTags({
      InvalidPayloadError: (e: InvalidPayloadError) =>
        Effect.succeed(Response.json({ error: e.message }, { status: 400 })),
      SchemaError: (e: SchemaError) =>
        Effect.succeed(
          Response.json(
            { error: e.message, issues: e.issues },
            { status: 400 },
          ),
        ),
    }),
    Effect.catchAllDefect((defect) =>
      Effect.logError("Unexpected defect", {
        defect: String(defect),
      }).pipe(
        Effect.as(
          Response.json({ error: "Internal server error" }, { status: 500 }),
        ),
      ),
    ),
  );
}

export function handleChat(body: ChatRequest, signal?: AbortSignal) {
  return Effect.gen(function* () {
    const guardrails = yield* GuardrailsService;

    // Field values go into the system prompt; mask personal identifiers first.
    // (User messages are masked when ConversationService hydrates them.)
    const { value: fieldState, counts: maskedInFields } = maskPiiDeep(
      body.fieldState,
    );
    if (totalMasked(maskedInFields) > 0) {
      yield* Effect.logInfo("Masked personal identifiers in field state", {
        ...maskedInFields,
      });
    }

    // Validate fieldState BEFORE it's used in buildPromptContext
    if (fieldState && Object.keys(fieldState).length > 0) {
      yield* guardrails.validateFormData(fieldState);
    }

    // Load or create conversation for server-side state management
    const conversationService = yield* ConversationService;
    const {
      id: conversationId,
      conversation,
      validatedMessages,
    } = yield* conversationService.loadOrCreate(body.id, body.formId);

    // Hydrate the incoming message BEFORE guardrails so extracted attachment
    // text (DOCX/XLSX/CSV/MD/TXT/PDF) is included in moderation.
    // Stored messages are already hydrated by ConversationService.loadOrCreate.
    const hydratedIncoming = yield* conversationService.hydrateMessage(
      body.message,
      conversationId,
    );

    // Validate user content from the HYDRATED message (injection + Mistral moderation).
    // This catches injection patterns in attachment text that would otherwise bypass.
    if (hydratedIncoming.role === "user") {
      const textParts = hydratedIncoming.parts
        .filter((p): p is TextPart => p.type === "text")
        .map((p) => p.text);
      if (textParts.length > 0) {
        yield* guardrails.validate({
          content: textParts,
          guardrails: ["injection", "mistral-moderation"],
          type: "input",
        });
      }
    }

    const form = yield* FormService.getById(body.formId, body.locale);

    // fieldState is already validated above — buildPromptContext returns ValidatedSystemPrompt
    const systemPrompt = yield* FormService.buildPromptContext({
      form,
      fieldState,
      currentStep: body.currentStep,
      locale: body.locale,
    });

    // Merge the incoming message into stored history and persist it. This
    // runs before budget so tool outputs aren't truncated, and it closes the
    // hole where plain user turns were never written to storage.
    // Both sources validated: stored messages (on load) + incoming (above).
    const mergeResult = yield* conversationService.mergeIncoming(
      conversationId,
      validatedMessages,
      hydratedIncoming,
    );

    // Apply budget to hydrated messages — sees real text content for accurate counts
    const budgetResult = yield* ContextBudgetService.applyBudget({
      messages: mergeResult.messages,
      systemPrompt: systemPrompt.systemPrompt,
      ragTokens: 15000,
    });

    // mergeIncoming already persisted the untruncated merged history; only a
    // truncation needs to overwrite storage with the trimmed set.
    if (budgetResult.wasTruncated) {
      yield* conversationService
        .replaceMessages(conversationId, budgetResult.messages.messages)
        .pipe(
          Effect.catchAll((e) =>
            Effect.logWarning("Failed to persist prepared messages", {
              error: e,
            }),
          ),
        );
    }

    // streamText uses hydrated messages — model sees full text content
    const aiService = yield* AIService;
    const result = yield* aiService.streamText({
      messages: budgetResult.messages,
      systemPrompt,
      aiConfig: form.aiConfiguration,
      abortSignal: signal,
      runtimeContext: { conversationId },
      toolsContext: {
        searchKnowledge: {
          knowledgeCollection: getKnowledgeCollection(form.id),
          locale: body.locale,
          lastCitationIndex: conversation.lastCitationIndex,
        },
      },
    });

    // Capture the current runtime for the onFinish callback.
    // onFinish runs as a plain async function after the stream ends,
    // outside the Effect context — Runtime.runPromise(rt) bridges back in.
    const rt = yield* Effect.runtime();

    const uiStream = toUIMessageStream({
      stream: result.stream,
      originalMessages: budgetResult.messages.messages,
      generateMessageId: generateId,
      onFinish: async ({ messages: finalMsgs, isAborted, isContinuation }) => {
        // persistStreamResult dehydrates internally — no format conversion here
        await Runtime.runPromise(rt)(
          conversationService
            .persistStreamResult(
              conversationId,
              finalMsgs,
              budgetResult.messages.messages.length,
              { wasAborted: isAborted, isContinuation },
            )
            .pipe(
              Effect.catchAll((e) =>
                Effect.logWarning("Failed to persist stream result", {
                  error: e,
                }),
              ),
            ),
        );
      },
    });

    return createUIMessageStreamResponse({
      stream: uiStream,
      consumeSseStream: consumeStream,
    });
  }).pipe(
    // GuardrailError → blocked stream response (body.locale in closure scope)
    Effect.catchTag("GuardrailError", () =>
      Effect.gen(function* () {
        const guardrails = yield* GuardrailsService;
        const msg = yield* guardrails.getBlockedMessage(
          body.locale as SupportedLocale,
          "chat",
        );
        const messageId = generateId();
        const stream = createUIMessageStream({
          execute: ({ writer }) => {
            writer.write({ type: "start", messageId });
            writer.write({ type: "text-start", id: messageId });
            writer.write({ type: "text-delta", id: messageId, delta: msg });
            writer.write({ type: "text-end", id: messageId });
            writer.write({ type: "finish", finishReason: "content-filter" });
          },
        });
        return createUIMessageStreamResponse({ stream });
      }),
    ),
    // Service errors → HTTP responses
    Effect.catchTags({
      NotFoundError: (e: NotFoundError) =>
        Effect.succeed(
          Response.json(
            { error: `${e.resource} not found: ${e.id}` },
            { status: 404 },
          ),
        ),
      MistralModerationError: () =>
        Effect.succeed(
          Response.json(
            {
              error: "Content moderation service unavailable",
              code: "MODERATION_UNAVAILABLE",
            },
            { status: 503 },
          ),
        ),
      AIError: (e: AIError) =>
        Effect.succeed(
          Response.json(
            { error: e.message || "AI service error", provider: e.provider },
            { status: 500 },
          ),
        ),
      StorageError: () =>
        Effect.succeed(
          Response.json(
            { error: "Storage service unavailable", code: "STORAGE_ERROR" },
            { status: 503 },
          ),
        ),
    }),
  );
}

export async function POST(request: Request): Promise<Response> {
  const handler = requestHandler(request);

  const spanContext = trace.getActiveSpan()?.spanContext();
  const program = spanContext
    ? handler.pipe(
        Effect.withParentSpan(
          Tracer.externalSpan({
            spanId: spanContext.spanId,
            traceId: spanContext.traceId,
            sampled: (spanContext.traceFlags & 1) !== 0,
          }),
        ),
      )
    : handler;

  return appRuntime.runPromise(program);
}
