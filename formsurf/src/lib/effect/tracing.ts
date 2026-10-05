/**
 * Tracing layer connecting Effect to Next.js's global OpenTelemetry tracer.
 *
 * Because this hands Effect the global tracer, Effect spans are OTel spans:
 * they inherit the exporter, the resource attributes and the sampler that
 * instrumentation.node.ts registered. Spans only leave the process if an OTLP
 * endpoint is configured (OTEL_EXPORTER_OTLP_TRACES_ENDPOINT, or the
 * signal-agnostic OTEL_EXPORTER_OTLP_ENDPOINT in local dev).
 */

import { OtelTracer, Resource } from "@effect/opentelemetry";
import { Layer } from "effect";
import { SERVICE_NAME } from "@/lib/observability/service-name";

export const TracingLayer = OtelTracer.layerGlobal.pipe(
  Layer.provide(Resource.layer({ serviceName: SERVICE_NAME })),
);
