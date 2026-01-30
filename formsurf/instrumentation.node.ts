/**
 * Node.js-specific OpenTelemetry Configuration
 *
 * Uses @vercel/otel for automatic instrumentation of Next.js.
 * Spans are only exported if OTEL_EXPORTER_OTLP_ENDPOINT is set.
 *
 * Environment variables:
 * - OTEL_EXPORTER_OTLP_ENDPOINT: OTLP endpoint (e.g., http://localhost:4318)
 * - OTEL_SERVICE_NAME: Override service name (defaults to 'formsurf')
 * - NEXT_OTEL_VERBOSE=1: Show all Next.js spans (not just top-level)
 */

import { registerOTel } from "@vercel/otel";

registerOTel({
  serviceName: "formsurf",
});
