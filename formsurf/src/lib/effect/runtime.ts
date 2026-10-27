/**
 * Application runtime for Effect programs.
 *
 * Persisted on globalThis so it survives Next.js module re-evaluations
 * within the same process (same pattern Next.js recommends for Prisma,
 * database pools, etc.). Without this, each worker or HMR cycle would
 * bootstrap a new runtime — recreating Valkey connections, API clients,
 * and tracing layers on every request.
 */

import { type Effect, Layer, ManagedRuntime } from "effect";

import { StructuredLogLayer } from "./logger";
import { withRequestSpan } from "./request-span";
import { AppLayer } from "./services";
import { AITelemetryLayer } from "./telemetry";
import { TracingLayer } from "./tracing";

// AppLayer is built with the tracer provided, not alongside it: services captured
// at construction (ToolRegistry hands them to tools) must carry the OTel tracer,
// or the spans they open go to the default tracer and are never exported.
const AppLayerWithTracing = AppLayer.pipe(
  Layer.provideMerge(TracingLayer),
  Layer.provideMerge(StructuredLogLayer),
  Layer.merge(AITelemetryLayer),
);

const appRuntime = ManagedRuntime.make(AppLayerWithTracing);

type AppServices = ManagedRuntime.ManagedRuntime.Services<typeof appRuntime>;

/**
 * Run an Effect program for the current request. The only way in: the runtime
 * itself is not exported, so every entry point gets the request span as its
 * parent (see withRequestSpan) and its traces and log lines join the request's.
 * Call it from the request handler, not from a detached callback.
 */
export const runEffect = <A, E>(
  program: Effect.Effect<A, E, AppServices>,
): Promise<A> => appRuntime.runPromise(withRequestSpan(program));
