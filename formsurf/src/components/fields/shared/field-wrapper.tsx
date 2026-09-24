"use client";

/**
 * FieldWrapper - Shared wrapper for form fields.
 * Handles label, description, error display, AI state visualization, and aria attributes.
 */

import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import type { EditSuggestion } from "@/hooks/types";
import type { FieldIds } from "@/hooks/use-field-ids";
import { fieldAnchorId } from "@/lib/field-anchor";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";
import { cn } from "@/lib/utils";
import { ExplainFieldButton } from "./explain-field-button";
import { FieldError as FieldErrorDisplay } from "./field-error";
import { SuggestionUI } from "./suggestion-ui";

/**
 * Simple error type for field wrapper.
 * Accepts either a simple { message?: string } object or undefined.
 */
type FieldWrapperError = { message?: string } | undefined;

/**
 * Safely extract error message string from error object.
 */
function getErrorMessage(error: FieldWrapperError): string | undefined {
  if (!error) return undefined;
  return typeof error.message === "string" ? error.message : undefined;
}

/**
 * The error slot, rendered whether or not there is an error.
 *
 * The box has to exist up front. Validation runs on blur, so a message can
 * appear or disappear on the very pointerdown that presses a button —
 * mounting or unmounting it there moves everything below by its own height
 * plus the stack gap (measured: 36px, which travels the wizard's Next
 * button). The browser then dispatches mousedown and mouseup to different
 * elements, or misses the button with both, and synthesises no click at all:
 * the press is silently swallowed and the user has to press twice.
 *
 * min-h-6 matches the message's 24px line box, so a one-line error draws
 * inside the space already reserved and shifts nothing.
 */
function FieldErrorSlot({
  id,
  error,
}: {
  id: string;
  error?: FieldWrapperError;
}) {
  return (
    <div className="min-h-6">
      {error ? (
        <FieldErrorDisplay id={id} message={getErrorMessage(error)} />
      ) : null}
    </div>
  );
}

export type FieldWrapperProps = {
  /** Field configuration from schema */
  config: ResolvedFieldConfig;
  /** Generated IDs from useFieldIds */
  ids: FieldIds;
  /** Field error with message */
  error?: FieldWrapperError;
  /** The input element(s) */
  children: ReactNode;
  /**
   * Layout variant:
   * - 'stacked': Label above input (default for text, select)
   * - 'inline': Label beside input (for checkbox)
   * - 'fieldset': Uses fieldset/legend (for radio groups)
   */
  variant?: "stacked" | "inline" | "fieldset";
  /** Whether the field is highlighted by AI */
  isHighlighted?: boolean;
  /** Current AI suggestion for this field */
  editSuggestion?: EditSuggestion | null;
  /** Callback to accept the suggestion */
  onAcceptSuggestion?: () => void;
  /** Callback to reject the suggestion */
  onRejectSuggestion?: () => void;
  /** Field ID for suggestion review focus targeting */
  fieldId?: string;
};

/**
 * Build aria-describedby from available IDs.
 */
function buildDescribedBy(
  descriptionId: string | undefined,
  errorId: string | undefined,
  suggestionId: string | undefined,
  hasDescription: boolean,
  hasError: boolean,
  hasSuggestion: boolean,
): string | undefined {
  const parts = [
    hasDescription ? descriptionId : null,
    hasError ? errorId : null,
    hasSuggestion ? suggestionId : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

// Highlight ring classes
const highlightClasses = "outline-2 outline-digg-green p-4 rounded-md";

function RequiredMark({ required }: { required: boolean }) {
  if (!required) return null;
  return (
    <span className="text-digg-error-text ml-1" aria-hidden="true">
      *
    </span>
  );
}

/**
 * Question text with the explain button in the same inline flow, so the
 * icon sits at the end of the last line of the label or legend.
 *
 * In the legend, the question text is wrapped in its own element so the
 * fieldset can point `aria-labelledby` at it. A group's name is computed
 * from the whole legend subtree, and a <button> inside contributes its own
 * name — the explain button's is "Ask the AI about <question>", so the
 * group was announcing the question twice, once per group, all 22 of them.
 * The button cannot simply move out: a <legend> does not share a line with
 * a following sibling, and the icon is meant to sit at the end of the
 * question's last line. `aria-labelledby` wins over the native legend in
 * the name computation, so the markup and the layout stay exactly as they
 * are and only the announced name changes.
 */
function FieldCaption({
  config,
  htmlFor,
  as = "label",
  className,
  captionId,
}: {
  config: ResolvedFieldConfig;
  htmlFor?: string;
  as?: "label" | "legend";
  className?: string;
  /** Id given to the question text itself, for the fieldset to point at. */
  captionId?: string;
}) {
  const button = (
    <ExplainFieldButton fieldId={config.id} label={config.label} />
  );

  if (as === "legend") {
    return (
      <legend className={cn("text-md font-medium text-brown-800", className)}>
        <span id={captionId}>{config.label}</span>
        <RequiredMark required={config.required} />
        {button}
      </legend>
    );
  }

  return (
    <>
      <Label htmlFor={htmlFor} className={cn("inline", className)}>
        {config.label}
        <RequiredMark required={config.required} />
      </Label>
      {button}
    </>
  );
}

/**
 * Shared field wrapper component.
 * Provides consistent structure for label, description, error, and AI state display.
 */
export function FieldWrapper({
  config,
  ids,
  error,
  children,
  variant = "stacked",
  isHighlighted = false,
  editSuggestion,
  onAcceptSuggestion,
  onRejectSuggestion,
  fieldId,
}: FieldWrapperProps) {
  const hasError = !!error;
  const hasDescription = !!config.description;
  const hasPendingSuggestion =
    editSuggestion && editSuggestion.status === "pending";
  const suggestionId = `${ids.inputId}-suggestion`;
  const captionId = `${ids.inputId}-caption`;

  const describedBy = buildDescribedBy(
    ids.descriptionId,
    ids.errorId,
    suggestionId,
    hasDescription,
    hasError,
    !!hasPendingSuggestion,
  );

  // Fieldset variant for radio and checkbox groups.
  //
  // A real <fieldset>, not a div: a group of options is ONE control with one
  // question and one error, so the name, the description and the validity all
  // belong to the group. <legend> only names the <fieldset> it sits inside,
  // and aria-describedby on a roleless <div> is announced to nobody —
  // assistive tech reads the description of the element that has focus, and
  // focus lands on an option inside. The options themselves stay unflagged;
  // marking each one invalid would announce "invalid" on every option as the
  // user arrows through the group.
  if (variant === "fieldset") {
    return (
      <fieldset
        data-field-name={fieldId}
        className={cn(
          "scroll-my-4 space-y-3 rounded-md",
          isHighlighted && highlightClasses,
        )}
        aria-labelledby={captionId}
        aria-describedby={describedBy}
        aria-invalid={hasError}
        data-field-wrapper={config.id}
        id={fieldAnchorId(config.id)}
      >
        <FieldCaption config={config} as="legend" captionId={captionId} />

        {hasDescription && (
          <p id={ids.descriptionId} className="text-sm text-digg-brown-100">
            {config.description}
          </p>
        )}

        {children}

        {hasPendingSuggestion && (
          <SuggestionUI
            id={suggestionId}
            suggestion={editSuggestion}
            config={config}
            onAccept={onAcceptSuggestion}
            onReject={onRejectSuggestion}
          />
        )}

        <FieldErrorSlot id={ids.errorId} error={error} />
      </fieldset>
    );
  }

  // Inline variant for checkboxes
  if (variant === "inline") {
    return (
      <div
        data-field-name={fieldId}
        className={cn(
          "scroll-my-4 space-y-2 rounded-md",
          isHighlighted && highlightClasses,
        )}
        data-field-wrapper={config.id}
        id={fieldAnchorId(config.id)}
      >
        <div className="flex items-start gap-3">
          {children}
          <div className="space-y-1">
            <div>
              <FieldCaption
                config={config}
                htmlFor={ids.inputId}
                className="cursor-pointer"
              />
            </div>

            {hasDescription && (
              <p id={ids.descriptionId} className="text-sm text-digg-brown-100">
                {config.description}
              </p>
            )}
          </div>
        </div>

        {hasPendingSuggestion && (
          <SuggestionUI
            id={suggestionId}
            suggestion={editSuggestion}
            config={config}
            onAccept={onAcceptSuggestion}
            onReject={onRejectSuggestion}
          />
        )}

        <FieldErrorSlot id={ids.errorId} error={error} />
      </div>
    );
  }

  // Default stacked variant
  return (
    <div
      data-field-name={fieldId}
      className={cn(
        "scroll-my-4 space-y-2 rounded-md",
        isHighlighted && highlightClasses,
      )}
      data-field-wrapper={config.id}
      id={fieldAnchorId(config.id)}
    >
      <div>
        <FieldCaption config={config} htmlFor={ids.inputId} />
      </div>

      {hasDescription && (
        <p id={ids.descriptionId} className="text-sm text-digg-brown-100">
          {config.description}
        </p>
      )}

      {children}

      {hasPendingSuggestion && (
        <SuggestionUI
          id={suggestionId}
          suggestion={editSuggestion}
          config={config}
          onAccept={onAcceptSuggestion}
          onReject={onRejectSuggestion}
        />
      )}

      <FieldErrorSlot id={ids.errorId} error={error} />
    </div>
  );
}

/**
 * Helper to get aria props for the input element.
 * Use this in wrapped field components.
 */
export function getAriaProps(
  ids: FieldIds,
  config: ResolvedFieldConfig,
  hasError: boolean,
  hasSuggestion: boolean = false,
) {
  const hasDescription = !!config.description;
  const suggestionId = `${ids.inputId}-suggestion`;
  const describedBy = buildDescribedBy(
    ids.descriptionId,
    ids.errorId,
    suggestionId,
    hasDescription,
    hasError,
    hasSuggestion,
  );

  return {
    "aria-invalid": hasError,
    "aria-describedby": describedBy,
    "aria-required": config.required,
  };
}
