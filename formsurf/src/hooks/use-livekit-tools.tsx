"use client";

/**
 * useLiveKitTools - Registers RPC handlers for voice agent tool execution.
 *
 * This hook bridges LiveKit RPC calls from the voice agent to the
 * existing useClientTools refs, enabling voice-based form interactions.
 *
 * RPC Methods:
 * - getFormContext: Returns form state for the voice agent's local context
 * - getFullFormContext: Returns formId, locale, fieldState for API calls (mirrors chat-provider)
 * - editField: Suggests a value for a form field
 * - highlightField: Highlights a field to draw attention
 * - navigateForm: Navigates multi-step forms
 *
 * @example
 * ```tsx
 * // Inside a component wrapped by LiveKitProvider
 * useLiveKitTools({ formId: 'user-registration', locale: 'en' });
 * // Now the voice agent can call editField, highlightField, navigateForm via RPC
 * ```
 */

import { useSessionContext } from "@livekit/components-react";
import { ConnectionState, type RpcInvocationData } from "livekit-client";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFormContext } from "react-hook-form";
import { useFormId } from "@/components/form/form-context-providers";
import {
  clientTools,
  getClientToolExecutor,
} from "@/lib/ai/tools/clientRegistry";
import type { WizardToolApi } from "@/lib/ai/tools/types";
import type { FieldState, FieldValue } from "./types";
import { useFieldHandlers } from "./use-field-handlers";
import { useOptionalWizard } from "./use-wizard";

const LOG_PREFIX = "[LiveKitRPC]";

/**
 * RPC method payloads from voice agent
 */
type EditFieldPayload = {
  fieldName: string;
  suggestedValue: string | number | boolean | string[];
  reasoning: string;
};

type HighlightFieldPayload = {
  fieldName: string;
  message?: string;
};

type NavigateFormPayload = {
  direction: "next" | "previous" | "goto";
  step?: number;
};

type FormContextResponse = {
  formId: string;
  fieldIds: string[];
  fieldState: Record<
    string,
    {
      value: unknown;
      isHighlighted: boolean;
      editSuggestion: unknown;
    }
  >;
};

/**
 * Full form context response for API calls.
 * Mirrors the data sent by chat-provider.tsx sendMessage.
 */
type FullFormContextResponse = {
  formId: string;
  locale: string;
  fieldState: Record<string, FieldState>;
};

/**
 * Hook that registers LiveKit RPC handlers for voice agent tool execution.
 *
 * Must be used within a LiveKitProvider and FieldHandlersProvider context.
 * Bridges RPC calls from the voice agent to the client-side tool handlers.
 */
export function useLiveKitTools() {
  const locale = useLocale();
  const formId = useFormId();
  const session = useSessionContext();
  const room = session.room;
  const { getHandler, getAllFieldIds, getAllMetadata } = useFieldHandlers();
  const formContext = useFormContext();
  const wizard = useOptionalWizard();

  // Wizard API handed to client tool executors (null on single-page forms).
  // Executors must use the landed page returned by goToPage or the
  // synchronous getCurrentPage — the reactive currentPage state only
  // updates when the provider re-renders.
  const wizardToolApi = useMemo<WizardToolApi | null>(
    () =>
      wizard
        ? {
            getCurrentPage: wizard.getCurrentPage,
            getPageCount: () => wizard.pages.length,
            // Tool-initiated navigation must not steal focus on failure
            goToPage: (page) => wizard.goToPage(page, { focusOnError: false }),
            getFieldPage: (fieldId) => wizard.pageForField(fieldId)?.page,
          }
        : null,
    [wizard],
  );

  // RPC handlers are registered once per connection (the effect below must
  // NOT depend on the wizard, or every page change would re-register all
  // RPC methods), so handlers read the current API through a ref.
  const wizardToolApiRef = useRef(wizardToolApi);
  wizardToolApiRef.current = wizardToolApi;

  // Build form context response for agent (legacy format)
  const getFormContextHandler = useCallback(
    async (_data: RpcInvocationData): Promise<string> => {
      console.log(`${LOG_PREFIX} getFormContext called`);

      const fieldIds = getAllFieldIds();
      const metadata = getAllMetadata();
      const formValues = formContext?.getValues?.() ?? {};

      const fieldState: FormContextResponse["fieldState"] = {};
      for (const fieldId of fieldIds) {
        const meta = metadata[fieldId];
        fieldState[fieldId] = {
          value: formValues[fieldId],
          isHighlighted: meta?.isHighlighted ?? false,
          editSuggestion: meta?.editSuggestion ?? null,
        };
      }

      const response: FormContextResponse = {
        formId: formId ?? "unknown",
        fieldIds,
        fieldState,
      };

      console.log(`${LOG_PREFIX} Returning getFormContext`, {
        formId: response.formId,
        fieldCount: fieldIds.length,
      });

      return JSON.stringify(response);
    },
    [formId, getAllFieldIds, getAllMetadata, formContext],
  );

  /**
   * Build full form context response for API calls.
   * Mirrors the data sent by chat-provider.tsx sendMessage.
   */
  const getFullFormContextHandler = useCallback(
    async (_data: RpcInvocationData): Promise<string> => {
      console.log(`${LOG_PREFIX} getFullFormContext called`);

      const fieldIds = getAllFieldIds();
      const metadata = getAllMetadata();
      const formValues = formContext?.getValues?.() ?? {};

      const fieldState: Record<string, FieldState> = {};
      for (const fieldId of fieldIds) {
        const meta = metadata[fieldId];
        const rawValue = formValues[fieldId];

        // Normalize value to match FieldValueSchema:
        // - string, number, boolean, string[] are valid
        // - undefined/null should be omitted (use undefined)
        let value: FieldValue | undefined;
        if (
          typeof rawValue === "string" ||
          typeof rawValue === "number" ||
          typeof rawValue === "boolean" ||
          (Array.isArray(rawValue) &&
            rawValue.every((v) => typeof v === "string"))
        ) {
          value = rawValue as FieldValue;
        }
        // If rawValue is undefined, null, or invalid, value stays undefined

        fieldState[fieldId] = {
          value,
          isHighlighted: meta?.isHighlighted ?? false,
          editSuggestion: meta?.editSuggestion,
        };
      }

      const response: FullFormContextResponse = {
        formId: formId ?? "unknown",
        locale,
        fieldState,
      };

      console.log(`${LOG_PREFIX} Returning getFullFormContext`, {
        formId: response.formId,
        locale: response.locale,
        fieldCount: Object.keys(fieldState).length,
      });

      return JSON.stringify(response);
    },
    [formId, locale, getAllFieldIds, getAllMetadata, formContext],
  );

  // Register RPC handlers when connected
  useEffect(() => {
    // Only register when actually connected
    if (session.connectionState !== ConnectionState.Connected) {
      return;
    }

    console.log(`${LOG_PREFIX} Registering RPC handlers...`);

    const handlers: Map<string, (data: RpcInvocationData) => Promise<string>> =
      new Map();
    for (const toolId of Object.keys(clientTools)) {
      const executor = getClientToolExecutor(toolId);
      if (!executor) continue;
      handlers.set(toolId, async (data: RpcInvocationData) => {
        try {
          const payload = JSON.parse(data.payload);
          const boundExecutor = executor({
            getHandler,
            getAllFieldIds,
            wizard: wizardToolApiRef.current,
          });

          await boundExecutor(payload);
          return "OK";
        } catch (error) {
          return error instanceof Error ? error.message : "Unknown error";
        }
      });
    }

    for (const [toolId, handler] of handlers.entries()) {
      room.registerRpcMethod(toolId, handler);
    }

    // Register RPC methods on the room
    room.registerRpcMethod("getFormContext", getFormContextHandler);
    room.registerRpcMethod("getFullFormContext", getFullFormContextHandler);

    console.log(`${LOG_PREFIX} RPC handlers registered`);

    // Cleanup: unregister on unmount or disconnect
    return () => {
      console.log(`${LOG_PREFIX} Unregistering RPC handlers...`);
      room.unregisterRpcMethod("getFormContext");
      room.unregisterRpcMethod("getFullFormContext");
      for (const toolId of handlers.keys()) {
        room.unregisterRpcMethod(toolId);
      }
    };
  }, [
    session.connectionState,
    room,
    getFormContextHandler,
    getFullFormContextHandler,
    getHandler,
    getAllFieldIds,
  ]);
}

export type {
  EditFieldPayload,
  FormContextResponse,
  FullFormContextResponse,
  HighlightFieldPayload,
  NavigateFormPayload,
};
