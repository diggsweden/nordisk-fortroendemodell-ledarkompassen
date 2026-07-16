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
