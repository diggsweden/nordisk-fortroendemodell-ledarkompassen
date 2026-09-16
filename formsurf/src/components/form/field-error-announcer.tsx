"use client";

/**
 * FieldErrorAnnouncer - the one voice for blur-time validation.
 *
 * Validation runs when the user leaves a field (`mode: "onTouched"`). The
 * message then appears under a field the user has already left, with focus
 * on the next one: a content change that takes no focus, which WCAG 4.1.3
 * says assistive tech must be able to announce anyway. The field's own
 * message is deliberately NOT a live region (see FieldError: N of them at
 * once, none naming its field, competing with the error summary), so this
 * single polite region at the form root speaks for all of them.
 *
 * What it says: "<question text>: <message>". The field's message alone
 * ("This field is required") names nothing once focus has moved on.
 *
 * When it stays quiet, on purpose:
 * - focus moved within the same field (arrowing through a radio group);
 * - focus left the form (a select's portaled list, a popover, the chat
 *   drawer) — the user is busy with something, not done with the field;
 * - a refusal was published: the summary takes focus and lists the field,
 *   and one announcement per event is the whole point.
 *
 * A live region only speaks on a CHANGE, so the region is emptied on every
 * leave and written after validation settles; the same error is therefore
 * announced again the next time the field is left. The write is deferred a
 * moment so a refusal provoked by the same click (blur, then Next) can
 * cancel it before it lands.
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFormContext } from "react-hook-form";

import { useBlockedNavigation } from "@/hooks/use-wizard";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";

/**
 * Long enough for the forward gate's own validation (same resolver, so the
 * same order of magnitude) to publish its refusal first; short enough that
 * a reader hears the note right after the next field's label.
 */
const SETTLE_MS = 50;

type FieldErrorAnnouncerProps = {
  /** Every field on the form — the source of the question texts announced */
  fieldConfigs: ResolvedFieldConfig[];
};

export function FieldErrorAnnouncer({
  fieldConfigs,
}: FieldErrorAnnouncerProps) {
  const t = useTranslations("forms");
  const { trigger, getFieldState } = useFormContext();
  const blocked = useBlockedNavigation();
  const [text, setText] = useState("");
  const regionRef = useRef<HTMLOutputElement>(null);
  const pendingWriteRef = useRef<number | null>(null);

  const cancelPendingWrite = useCallback(() => {
    if (pendingWriteRef.current !== null) {
      window.clearTimeout(pendingWriteRef.current);
      pendingWriteRef.current = null;
    }
  }, []);

  useEffect(() => {
    // The enclosing form, found from the region itself so this works in
    // either layout without being handed a ref.
    const form = regionRef.current?.closest("form");
    if (!form) return;

    const onFocusOut = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      const wrapper = event.target.closest("[data-field-wrapper]");
      if (!wrapper) return;
      const fieldId = wrapper.getAttribute("data-field-wrapper");
      if (!fieldId) return;

      const next = event.relatedTarget;
      if (next instanceof Element) {
        if (wrapper.contains(next)) return;
        // Same form? Compared through closest() rather than form.contains():
        // happy-dom's HTMLFormElement is a Proxy whose contains() denies its
        // own descendants, and closest() identity holds there and in
        // browsers alike.
        if (next.closest("form") !== form) return;
      }

      cancelPendingWrite();
      setText("");
      // Validate the one field, rather than waiting on RHF's own blur
      // validation: that runs, but nothing tells us when it has finished.
      // Same resolver, same result, and never a focus move.
      void trigger(fieldId, { shouldFocus: false }).then((valid) => {
        if (valid) return;
        const message = getFieldState(fieldId).error?.message;
        if (typeof message !== "string" || message.length === 0) return;
        const label =
          fieldConfigs.find((config) => config.id === fieldId)?.label ??
          fieldId;
        cancelPendingWrite();
        pendingWriteRef.current = window.setTimeout(() => {
          pendingWriteRef.current = null;
          setText(t("errorAnnouncement", { label, message }));
        }, SETTLE_MS);
      });
    };

    form.addEventListener("focusout", onFocusOut);
    return () => {
      form.removeEventListener("focusout", onFocusOut);
      cancelPendingWrite();
    };
  }, [trigger, getFieldState, fieldConfigs, t, cancelPendingWrite]);

  // A refusal supersedes a blur note: the summary announces it, by name.
  useEffect(() => {
    if (!blocked) return;
    cancelPendingWrite();
    setText("");
  }, [blocked, cancelPendingWrite]);

  return (
    <output
      ref={regionRef}
      aria-live="polite"
      aria-atomic="true"
      data-testid="field-error-announcer"
      className="sr-only"
    >
      {text}
    </output>
  );
}
