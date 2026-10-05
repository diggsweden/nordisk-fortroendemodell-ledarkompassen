/**
 * Parent an Effect program on the OpenTelemetry span of the request that runs it.
 *
 * Next.js opens a span per request (the server action POST, the route handler,
 * the RSC render) and keeps it in AsyncLocalStorage. Effect fibers do not run in
 * the caller's async context, so a span Effect opens without an Effect parent
 * would read whatever OTel context happens to be active when the fiber runs:
 * nothing at all on Effect 4, sometimes a stale span on Effect 3. Either way the
 * work splits off into its own trace.
 *
 * This reads the request span while still on the caller's async context and
 * hands its identity to the program as data, via `Tracer.externalSpan` in the
 * Effect context. OtelTracer then parents spans on it without looking at
 * AsyncLocalStorage, and the logger finds it for `trace_id`.
 */

import { trace } from "@opentelemetry/api";
import { type Context, Effect, Tracer } from "effect";

/**
 * Call synchronously from the request handler: the active span is read when
 * this runs, not when the program does. Without an active span (no tracing, or
 * outside a request) the program is returned unchanged.
 */
export const withRequestSpan = <A, E, R>(
  program: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> => {
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (!spanContext) return program;

  return program.pipe(
    Effect.withParentSpan(
      Tracer.externalSpan({
        spanId: spanContext.spanId,
        traceId: spanContext.traceId,
        sampled: (spanContext.traceFlags & 1) !== 0,
      }),
    ),
  );
};

/**
 * Run an Effect program from a plain callback (an AI SDK tool `execute`, a
 * download handler, `onFinish`) with services captured earlier via
 * `Effect.context()`. The span active when the callback fires (the SDK's
 * `execute_tool` span, say) becomes the program's parent; services captured at
 * layer construction carry no parent of their own, so without this their spans
 * would start traces of their own.
 */
export const runWithServices =
  <R>(services: Context.Context<R>) =>
  <A, E>(program: Effect.Effect<A, E, R>): Promise<A> =>
    Effect.runPromiseWith(services)(withRequestSpan(program));
