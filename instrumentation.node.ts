/**
 * Node.js-specific OpenTelemetry Configuration
 *
 * Uses @vercel/otel for automatic instrumentation of Next.js.
 *
 * No exporter is constructed here. @vercel/otel's "auto" default builds an
 * OTLP exporter from the standard OTEL_* environment variables, so switching
 * backends is a config change and never a code change:
 *
 * - Local dev:  OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 (docker-compose jaeger)
 * - Upsun:      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://jaeger.internal/v1/traces
 *               plus _HEADERS / _PROTOCOL / sampler vars, all set in
 *               formsurf/.environment
 *
 * Other variables @vercel/otel honours that we rely on:
 * - OTEL_SERVICE_NAME: service.name (see SERVICE_NAME below)
 * - OTEL_RESOURCE_ATTRIBUTES: deployment.environment, service.version
 * - OTEL_TRACES_SAMPLER / OTEL_TRACES_SAMPLER_ARG: sampling
 * - NEXT_OTEL_VERBOSE=1: show all Next.js spans, not just top-level
 *
 * AI SDK telemetry is registered here too. Once an integration is registered,
 * every AI SDK call emits GenAI spans by default, so per-call options decide
 * what is recorded — see src/lib/observability/ai-telemetry.ts.
 *
 * `runtimeContext: true` is the one supplemental attribute we enable: it emits
 * the per-call labels we pass as `ai.settings.context.*` (e.g. which compliance
 * area a generation belongs to), and is not gated by input/output recording.
 */

import { OpenTelemetry } from "@ai-sdk/otel";
import { registerOTel } from "@vercel/otel";
import { registerTelemetry } from "ai";
import { SERVICE_NAME } from "@/lib/observability/service-name";

registerOTel({
  serviceName: SERVICE_NAME,
});

registerTelemetry(new OpenTelemetry({ runtimeContext: true }));
