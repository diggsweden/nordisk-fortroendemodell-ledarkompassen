"use client";

/**
 * useLiveKitTools - Registers RPC handlers for voice agent tool execution.
 *
 * This hook bridges LiveKit RPC calls from the voice agent to the
 * existing useClientTools refs, enabling voice-based form interactions.
 *
 * @example
 * ```tsx
 * // Inside a component wrapped by LiveKitProvider
 * useLiveKitTools();
 * // Now the voice agent can call editField, highlightField, navigateForm via RPC
 * ```
 */

import { useEffect, useCallback } from "react";
import { useSessionContext } from "@livekit/components-react";
import { useClientTools } from "./use-client-tools";
import { useFieldHandlers } from "./use-field-handlers";
import { useFormContext } from "react-hook-form";
import { ConnectionState, type RpcInvocationData } from "livekit-client";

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
 * Hook that registers LiveKit RPC handlers for voice agent tool execution.
 *
 * Must be used within a LiveKitProvider and FieldHandlersProvider context.
 * Bridges RPC calls from the voice agent to the client-side tool handlers.
 */
export function useLiveKitTools(formId?: string) {
    const session = useSessionContext();
    const room = session.room;
    const localParticipant = room.localParticipant;
    const { highlightField, suggestEdit, navigateForm } = useClientTools();
    const { getAllFieldIds, getAllMetadata } = useFieldHandlers();
    const formContext = useFormContext();

    // Build form context response for agent
    const getFormContextHandler = useCallback(
        async (_data: RpcInvocationData): Promise<string> => {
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

            return JSON.stringify(response);
        },
        [formId, getAllFieldIds, getAllMetadata, formContext],
    );

    // Handle editField RPC call
    const editFieldHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(data.payload) as EditFieldPayload;
                const result = suggestEdit.current(
                    payload.fieldName,
                    payload.suggestedValue,
                    payload.reasoning,
                );
                return result;
            } catch (error) {
                return `Error: ${error instanceof Error ? error.message : "Unknown error"}`;
            }
        },
        [suggestEdit],
    );

    // Handle highlightField RPC call
    const highlightFieldHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(
                    data.payload,
                ) as HighlightFieldPayload;
                const result = highlightField.current(payload.fieldName);
                return result;
            } catch (error) {
                return `Error: ${error instanceof Error ? error.message : "Unknown error"}`;
            }
        },
        [highlightField],
    );

    // Handle navigateForm RPC call
    const navigateFormHandler = useCallback(
        async (data: RpcInvocationData): Promise<string> => {
            try {
                const payload = JSON.parse(data.payload) as NavigateFormPayload;
                const result = navigateForm.current(
                    payload.direction,
                    payload.step,
                );
                return result;
            } catch (error) {
                return `Error: ${error instanceof Error ? error.message : "Unknown error"}`;
            }
        },
        [navigateForm],
    );

    // Register RPC handlers when connected
    useEffect(() => {
        // Only register when actually connected
        if (session.connectionState !== ConnectionState.Connected) {
            return;
        }

        // Register RPC methods on the room
        room.registerRpcMethod("getFormContext", getFormContextHandler);
        room.registerRpcMethod("editField", editFieldHandler);
        room.registerRpcMethod("highlightField", highlightFieldHandler);
        room.registerRpcMethod("navigateForm", navigateFormHandler);

        // Cleanup: unregister on unmount or disconnect
        return () => {
            room.unregisterRpcMethod("getFormContext");
            room.unregisterRpcMethod("editField");
            room.unregisterRpcMethod("highlightField");
            room.unregisterRpcMethod("navigateForm");
        };
    }, [
        session.connectionState,
        room,
        getFormContextHandler,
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
};
