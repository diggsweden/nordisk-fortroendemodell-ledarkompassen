"use client";

/**
 * FieldStateDevtool - Dev-only inspector for per-field state.
 *
 * Two tabs, snapshotted on open and on demand via Refresh (no polling):
 *   - "LLM": exactly what the chat request sends as field state — the
 *     committed value (see committedFieldValue), highlight, and suggestion —
 *     filtered to the fields we actually send (see shouldSendFieldToModel).
 *   - "RHF": the raw react-hook-form view — the live field value plus
 *     touched / dirty flags, for spotting divergence from what ships.
 *
 * Field metadata is stored in refs by design (FieldHandlersProvider never
 * uses state, to avoid re-renders), so there is nothing to subscribe to; the
 * panel snapshots on demand instead.
 *
 * Excluded from production bundles via the NODE_ENV guard below.
 */

import { useCallback, useState } from "react";
import { useFormContext } from "react-hook-form";

import type { EditSuggestion, FieldValue } from "@/hooks/types";
import { useFieldHandlers } from "@/hooks/use-field-handlers";
import {
  committedFieldValue,
  shouldSendFieldToModel,
} from "@/lib/ai/field-state-filter";

type FieldRow = {
  fieldId: string;
  rhfValue: FieldValue | undefined;
  sentToLlm: boolean;
  sentValue: FieldValue | null | undefined;
  isHighlighted: boolean;
  isDirty: boolean;
  isTouched: boolean;
  suggestion: EditSuggestion | null;
};

type Tab = "llm" | "rhf";

function formatValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "(empty)";
  if (Array.isArray(value))
    return value.length ? `[${value.join(", ")}]` : "[]";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function flag(on: boolean): string {
  return on ? "yes" : "—";
}

/** Scroll the form to a field and focus its input. Uses the data-field-wrapper
 *  attribute FieldWrapper already sets, so no per-input IDs are needed. */
function scrollToField(fieldId: string) {
  if (typeof document === "undefined") return;
  const selector = `[data-field-wrapper="${CSS.escape(fieldId)}"]`;
  const wrapper = document.querySelector(selector);
  if (!wrapper) return;
  wrapper.scrollIntoView({ behavior: "smooth", block: "center" });
  const input =
    wrapper.querySelector<HTMLElement>(`[name="${CSS.escape(fieldId)}"]`) ??
    wrapper.querySelector<HTMLElement>("input, textarea, select, [tabindex]");
  input?.focus({ preventScroll: true });
}

function FieldNameCell({ fieldId }: { fieldId: string }) {
  return (
    <td className="px-2 py-1">
      <button
        type="button"
        onClick={() => scrollToField(fieldId)}
        className="text-slate-700 underline decoration-dotted underline-offset-2 hover:text-slate-950 hover:decoration-solid"
        title="Scroll to field"
      >
        {fieldId}
      </button>
    </td>
  );
}

function FieldStatePanel() {
  const { getValues } = useFormContext();
  const { getAllFieldIds, getAllMetadata } = useFieldHandlers();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("llm");
  const [rows, setRows] = useState<FieldRow[]>([]);

  const snapshot = useCallback(() => {
    const metadata = getAllMetadata();
    const allValues = getValues();
    // dirty/touched come from getValues' live masks, not formState (which is a
    // frozen React-state snapshot here since nothing subscribes to it).
    const dirtyValues = getValues(undefined, { dirtyFields: true }) as Record<
      string,
      unknown
    >;
    const touchedValues = getValues(undefined, {
      touchedFields: true,
    }) as Record<string, unknown>;

    const next = getAllFieldIds().map((fieldId): FieldRow => {
      const meta = metadata[fieldId];
      const rhfValue = allValues[fieldId] as FieldValue | undefined;
      const editSuggestion = meta?.editSuggestion ?? null;
      // Mirror getFieldState exactly: committed value + same filter.
      const state = {
        value: committedFieldValue(rhfValue, editSuggestion),
        isHighlighted: meta?.isHighlighted ?? false,
        editSuggestion,
      };
      return {
        fieldId,
        rhfValue,
        sentToLlm: shouldSendFieldToModel(state),
        sentValue: state.value,
        isHighlighted: state.isHighlighted,
        isDirty: fieldId in dirtyValues,
        isTouched: fieldId in touchedValues,
        suggestion: editSuggestion,
      };
    });
    setRows(next);
  }, [getAllFieldIds, getAllMetadata, getValues]);

  const handleToggle = useCallback(() => {
    setOpen((prev) => {
      const nextOpen = !prev;
      if (nextOpen) snapshot();
      return nextOpen;
    });
  }, [snapshot]);

  // Anchored bottom-LEFT, offset past Next's own dev indicator. Bottom-right
  // is taken by the chat FAB and, under lg, by the full-width chat drawer —
  // this devtool sat on top of both and swallowed their clicks.
  if (!open) {
    return (
      <button
        type="button"
        onClick={handleToggle}
        className="fixed bottom-4 left-20 z-50 rounded-full bg-slate-900 px-4 py-2 font-mono text-xs text-white shadow-lg hover:bg-slate-700"
      >
        field state
      </button>
    );
  }

  const sentRows = rows.filter((r) => r.sentToLlm);
  const omittedCount = rows.length - sentRows.length;

  return (
    <section
      aria-label="Field state devtool"
      className="fixed bottom-4 left-4 z-50 flex max-h-[70vh] w-[min(42rem,calc(100vw-2rem))] flex-col rounded-lg border border-slate-300 bg-white shadow-xl"
    >
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
        <div
          role="tablist"
          aria-label="Field state view"
          className="flex gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "llm"}
            onClick={() => setTab("llm")}
            className={`rounded px-2 py-1 font-mono text-xs ${
              tab === "llm"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            LLM ({sentRows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "rhf"}
            onClick={() => setTab("rhf")}
            className={`rounded px-2 py-1 font-mono text-xs ${
              tab === "rhf"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            RHF ({rows.length})
          </button>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={snapshot}
            className="rounded bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700 hover:bg-slate-200"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={handleToggle}
            className="rounded bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700 hover:bg-slate-200"
          >
            Close
          </button>
        </div>
      </header>

      <div className="overflow-auto">
        {tab === "llm" ? (
          <table className="w-full border-collapse font-mono text-xs">
            <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-2 py-1 font-medium">field</th>
                <th className="px-2 py-1 font-medium">value</th>
                <th className="px-2 py-1 font-medium">hl</th>
                <th className="px-2 py-1 font-medium">suggestion</th>
              </tr>
            </thead>
            <tbody>
              {sentRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-2 py-3 text-center text-slate-400"
                  >
                    Nothing sent to the model yet.
                  </td>
                </tr>
              ) : (
                sentRows.map((row) => (
                  <tr key={row.fieldId} className="border-t border-slate-100">
                    <FieldNameCell fieldId={row.fieldId} />
                    <td className="px-2 py-1 text-slate-900">
                      {formatValue(row.sentValue)}
                    </td>
                    <td className="px-2 py-1 text-slate-500">
                      {flag(row.isHighlighted)}
                    </td>
                    <td className="px-2 py-1 text-slate-500">
                      {row.suggestion
                        ? `${row.suggestion.status}: ${formatValue(row.suggestion.suggestedValue)}`
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse font-mono text-xs">
            <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-2 py-1 font-medium">field</th>
                <th className="px-2 py-1 font-medium">value</th>
                <th className="px-2 py-1 font-medium">touched</th>
                <th className="px-2 py-1 font-medium">dirty</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-2 py-3 text-center text-slate-400"
                  >
                    No registered fields.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.fieldId} className="border-t border-slate-100">
                    <FieldNameCell fieldId={row.fieldId} />
                    <td className="px-2 py-1 text-slate-900">
                      {formatValue(row.rhfValue)}
                    </td>
                    <td className="px-2 py-1 text-slate-500">
                      {flag(row.isTouched)}
                    </td>
                    <td className="px-2 py-1 text-slate-500">
                      {flag(row.isDirty)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {tab === "llm" && omittedCount > 0 ? (
        <footer className="border-t border-slate-200 px-3 py-1.5 font-mono text-[11px] text-slate-400">
          {omittedCount} field{omittedCount === 1 ? "" : "s"} omitted (empty, no
          highlight or suggestion)
        </footer>
      ) : null}
    </section>
  );
}

/**
 * Renders the field-state inspector in development only. In production this
 * returns null and the panel implementation is tree-shaken out.
 */
export function FieldStateDevtool() {
  if (process.env.NODE_ENV === "production") return null;
  return <FieldStatePanel />;
}
