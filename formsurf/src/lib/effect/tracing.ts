/**
 * Tracing layer connecting Effect to Next.js's global OpenTelemetry tracer.
 * Spans only export if OTEL_EXPORTER_OTLP_ENDPOINT is set.
 */

import { Resource, Tracer } from "@effect/opentelemetry";
import { Layer } from "effect";

export const TracingLayer = Tracer.layerGlobal.pipe(
  Layer.provide(Resource.layer({ serviceName: "formsurf" })),
);
