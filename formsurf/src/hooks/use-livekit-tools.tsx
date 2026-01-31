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

import { useEffect, useCallback } from "react";
import { useSessionContext } from "@livekit/components-react";
import { useClientTools } from "./use-client-tools";
import { useFieldHandlers } from "./use-field-handlers";
import { useFormContext } from "react-hook-form";
import { ConnectionState, type RpcInvocationData } from "livekit-client";
import type { FieldState, FieldValue } from "./types";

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

type UseLiveKitToolsOptions = {
    formId?: string;
    locale?: string;
};

/**
 * Hook that registers LiveKit RPC handlers for voice agent tool execution.
 *
 * Must be used within a LiveKitProvider and FieldHandlersProvider context.
 * Bridges RPC calls from the voice agent to the client-side tool handlers.
 */
export function useLiveKitTools(options: UseLiveKitToolsOptions = {}) {
    const { formId, locale = "en" } = options;
    const session = useSessionContext();
    const room = session.room;
    const { highlightField, suggestEdit, navigateForm } = useClientTools();
    const { getAllFieldIds, getAllMetadata } = useFieldHandlers();
    const formContext = useFormContext();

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
        [formId, getAllFieldIds, getAllMetadata, formContext]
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
        [formId, locale, getAllFieldIds, getAllMetadata, formContext]
    );

    // Handle editField RPC call
    const editFieldHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(data.payload) as EditFieldPayload;
                console.log(`${LOG_PREFIX} editField received`, {
                    fieldName: payload.fieldName,
                    suggestedValue: payload.suggestedValue,
                });
                const result = suggestEdit.current(
                    payload.fieldName,
                    payload.suggestedValue,
                    payload.reasoning
                );
                console.log(`${LOG_PREFIX} editField result: ${result}`);
                return result;
            } catch (error) {
                console.error(`${LOG_PREFIX} editField error:`, error);
                return `Error: ${
                    error instanceof Error ? error.message : "Unknown error"
                }`;
            }
        },
        [suggestEdit]
    );

    // Handle highlightField RPC call
    const highlightFieldHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(
                    data.payload
                ) as HighlightFieldPayload;
                console.log(`${LOG_PREFIX} highlightField received`, {
                    fieldName: payload.fieldName,
                    message: payload.message,
                });
                const result = highlightField.current(payload.fieldName);
                console.log(`${LOG_PREFIX} highlightField result: ${result}`);
                return result;
            } catch (error) {
                console.error(`${LOG_PREFIX} highlightField error:`, error);
                return `Error: ${
                    error instanceof Error ? error.message : "Unknown error"
                }`;
            }
        },
        [highlightField]
    );

    // Handle navigateForm RPC call
    const navigateFormHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(data.payload) as NavigateFormPayload;
                console.log(`${LOG_PREFIX} navigateForm received`, {
                    direction: payload.direction,
                    step: payload.step,
                });
                const result = navigateForm.current(
                    payload.direction,
                    payload.step
                );
                console.log(`${LOG_PREFIX} navigateForm result: ${result}`);
                return result;
            } catch (error) {
                console.error(`${LOG_PREFIX} navigateForm error:`, error);
                return `Error: ${
                    error instanceof Error ? error.message : "Unknown error"
                }`;
            }
        },
        [navigateForm]
    );

    // Register RPC handlers when connected
    useEffect(() => {
        // Only register when actually connected
        if (session.connectionState !== ConnectionState.Connected) {
            return;
        }

        console.log(`${LOG_PREFIX} Registering RPC handlers...`);

        // Register RPC methods on the room
        room.registerRpcMethod("getFormContext", getFormContextHandler);
        room.registerRpcMethod("getFullFormContext", getFullFormContextHandler);
        room.registerRpcMethod("editField", editFieldHandler);
        room.registerRpcMethod("highlightField", highlightFieldHandler);
        room.registerRpcMethod("navigateForm", navigateFormHandler);

        console.log(`${LOG_PREFIX} RPC handlers registered`);

        // Cleanup: unregister on unmount or disconnect
        return () => {
            console.log(`${LOG_PREFIX} Unregistering RPC handlers...`);
            room.unregisterRpcMethod("getFormContext");
            room.unregisterRpcMethod("getFullFormContext");
            room.unregisterRpcMethod("editField");
            room.unregisterRpcMethod("highlightField");
            room.unregisterRpcMethod("navigateForm");
        };
    }, [
        session.connectionState,
        room,
        getFormContextHandler,
        getFullFormContextHandler,
        editFieldHandler,
        highlightFieldHandler,
        navigateFormHandler,
    ]);
}

export type {
    EditFieldPayload,
    HighlightFieldPayload,
    NavigateFormPayload,
    FormContextResponse,
    FullFormContextResponse,
    UseLiveKitToolsOptions,
};
