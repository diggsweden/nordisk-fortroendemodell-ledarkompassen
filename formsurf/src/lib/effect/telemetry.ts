/**
 * AI SDK telemetry layer.
 *
 * AI SDK v7 replaced per-model devtools middleware with a global telemetry
 * registration (`registerTelemetry`). Telemetry is enabled by default, so a
 * single registration captures every generateText/streamText/generateObject
 * call — no need to wrap individual language models anymore.
 *
 * Registration is a one-time global side effect. It runs when the layer is
 * built, which — via the app's ManagedRuntime — happens exactly once per
 * process, so DevTools is not registered more than once.
 *
 * This is not the only registration: `instrumentation.node.ts` registers the
 * OpenTelemetry integration for every environment. `registerTelemetry` appends
 * to a global array rather than replacing, so in development both integrations
 * receive events — DevTools locally, OTel to Jaeger.
 *
 * What each call records is decided per call site, in
 * `src/lib/observability/ai-telemetry.ts`.
 *
 * Provider selection is NODE_ENV-based:
 * - development → DevTools telemetry (dynamically imported, keeping
 *   `@ai-sdk/devtools` out of the production bundle)
 * - production  → no-op (`Layer.empty`)
 */

import "server-only";

import { registerTelemetry } from "ai";
import { Effect, Layer } from "effect";

/**
 * Registers AI SDK DevTools telemetry. `@ai-sdk/devtools` is imported
 * dynamically so it is only pulled in when this layer is actually built
 * (development), never in the production bundle.
 */
const DevToolsTelemetryLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { DevToolsTelemetry } = yield* Effect.promise(
      () => import("@ai-sdk/devtools"),
    );
    registerTelemetry(DevToolsTelemetry());
    yield* Effect.log("AI DevTools telemetry registered");
  }),
);

/**
 * Telemetry layer for the application runtime. Swap the development branch
 * to register a different telemetry provider if needed.
 */
export const AITelemetryLayer =
  process.env.NODE_ENV === "development" ? DevToolsTelemetryLayer : Layer.empty;
