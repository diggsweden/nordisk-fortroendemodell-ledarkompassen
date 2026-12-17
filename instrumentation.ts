/**
 * Next.js Instrumentation File
 *
 * This file is automatically loaded by Next.js at startup.
 * It sets up OpenTelemetry for the entire application.
 *
 * @see https://nextjs.org/docs/pages/guides/open-telemetry
 */

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation.node");
  }
}
