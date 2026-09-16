/**
 * Encode a value as a JS literal safe to embed in an inline script body.
 * JSON escapes quotes and backslashes; `<` is escaped too so a value can
 * never close the surrounding `<script>` element. Values JSON has no
 * representation for (undefined, functions, symbols) become `undefined`.
 */
export function toScriptLiteral(value: unknown): string {
  return (JSON.stringify(value) ?? "undefined").replace(/</g, "\\u003c");
}

/**
 * A `<script>` that runs on the server-rendered HTML only.
 *
 * Executes synchronously while the browser parses the HTML, before first
 * paint and before React hydrates. In the browser it renders as
 * `text/plain` so a client-side render (soft navigation) never executes it,
 * and React does not warn about producing `<script>` during render.
 * `suppressHydrationWarning` covers the deliberate `type` mismatch.
 *
 * Pattern from the Next.js guide "How to prevent flash before hydration":
 * https://nextjs.org/docs/app/guides/preventing-flash-before-hydration
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the body is built from JSON-encoded literals by the caller (see local-date.tsx)
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
