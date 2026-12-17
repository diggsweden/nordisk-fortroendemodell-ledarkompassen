/**
 * The OTel `service.name` for this app.
 *
 * It has to be identical in two places that are wired up independently — the
 * @vercel/otel registration in instrumentation.node.ts and the Effect resource
 * in src/lib/effect/tracing.ts. When they disagree, one process shows up as two
 * services and traces split in the UI.
 *
 * Deliberately dependency-free: instrumentation.node.ts runs before anything
 * else, so it must not pull effect or @effect/opentelemetry in through this
 * import.
 */
export const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? "formsurf";
