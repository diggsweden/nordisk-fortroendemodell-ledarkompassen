"use client";

/**
 * FormChatBridge — Registers form context with the layout-level ChatProvider.
 *
 * Renders nothing visible. Place inside FormContextProviders on the form page.
 * On mount: registers field state getter + field handlers with ChatModeContext.
 * On unmount: unregisters, reverting chat to standalone mode.
 */

import { useMemo, useRef } from "react";
import { useFormContext } from "react-hook-form";

import type { FieldState, FieldValue } from "@/hooks/types";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import { type FormRegistration, useRegisterFormChat } from "./chat-mode";

export function FormChatBridge() {
  const fieldHandlers = useFieldHandlers();
  const { getValues } = useFormContext();

  // Keep refs so the registration object is stable but always reads current values
  const fieldHandlersRef = useRef(fieldHandlers);
  fieldHandlersRef.current = fieldHandlers;

  const getValuesRef = useRef(getValues);
  getValuesRef.current = getValues;

  const registration = useMemo<FormRegistration>(
    () => ({
      getFieldState: () => {
        const fh = fieldHandlersRef.current;
        const metadata = fh.getAllMetadata();
        const formValues = getValuesRef.current();
        const fieldIds = fh.getAllFieldIds();
        const fieldState: Record<string, FieldState> = {};

        for (const fieldId of fieldIds) {
          const meta = metadata[fieldId];
          fieldState[fieldId] = {
            value: formValues[fieldId] as FieldValue,
            isHighlighted: meta.isHighlighted,
            editSuggestion: meta.editSuggestion,
          };
        }

        return fieldState;
      },
      fieldHandlers: {
        getHandler: (...args) => fieldHandlersRef.current.getHandler(...args),
        getAllFieldIds: () => fieldHandlersRef.current.getAllFieldIds(),
        getAllMetadata: () => fieldHandlersRef.current.getAllMetadata(),
        registerHandler: (...args) =>
          fieldHandlersRef.current.registerHandler(...args),
        unregisterHandler: (...args) =>
          fieldHandlersRef.current.unregisterHandler(...args),
      },
    }),
    [],
  );

  useRegisterFormChat(registration);

  return null;
}
