/**
 * Node.js-specific OpenTelemetry Configuration
 *
 * Uses @vercel/otel for automatic instrumentation of Next.js.
 *
 * Production (Upsun): When GCP_CLIENT_EMAIL and GCP_PRIVATE_KEY are set,
 * traces are exported directly to Google Cloud Trace via the Cloud Trace
 * exporter. No OTLP endpoint needed.
 *
 * Local dev: Falls back to "auto" which uses OTEL_EXPORTER_OTLP_ENDPOINT
 * (points to Jaeger at http://localhost:4318).
 *
 * Environment variables:
 * - GCP_CLIENT_EMAIL: Service account email for Cloud Trace (production)
 * - GCP_PRIVATE_KEY: Service account private key for Cloud Trace (production)
 * - OTEL_EXPORTER_OTLP_ENDPOINT: OTLP endpoint for local dev (e.g., http://localhost:4318)
 * - OTEL_SERVICE_NAME: Override service name (defaults to 'formsurf')
 * - NEXT_OTEL_VERBOSE=1: Show all Next.js spans (not just top-level)
 */

import { registerOTel } from "@vercel/otel";

registerOTel({
  serviceName: "formsurf",
});
