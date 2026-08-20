/**
 * Application runtime for Effect programs.
 *
 * Persisted on globalThis so it survives Next.js module re-evaluations
 * within the same process (same pattern Next.js recommends for Prisma,
 * database pools, etc.). Without this, each worker or HMR cycle would
 * bootstrap a new runtime — recreating Valkey connections, API clients,
 * and tracing layers on every request.
 */

import { Layer, ManagedRuntime } from "effect";

import { StructuredLogLayer } from "./logger";
import { AppLayer } from "./services";
import { AITelemetryLayer } from "./telemetry";
import { TracingLayer } from "./tracing";

const AppLayerWithTracing = TracingLayer.pipe(
  Layer.provideMerge(AppLayer),
  Layer.provideMerge(StructuredLogLayer),
  Layer.merge(AITelemetryLayer),
);

export const appRuntime = ManagedRuntime.make(AppLayerWithTracing);
