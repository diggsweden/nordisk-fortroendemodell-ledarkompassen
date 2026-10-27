/**
 * Structured JSON logging for stdout, correlated with traces.
 *
 * Upsun captures stdout into the app log (`upsun log --app frontend app`), so
 * one JSON object per line is the whole log pipeline — there is no log store.
 * What makes that workable is `trace_id`: copy a trace ID out of the Jaeger UI,
 * grep the app log for it, and you have every log line that request produced.
 *
 * The trace and span IDs come from Effect's own fiber context rather than
 * `@opentelemetry/api`. TracingLayer hands Effect the global OTel tracer, so the
 * current `Tracer.ParentSpan` already carries the OTel IDs, and reading it out of
 * the logging fiber's context does not depend on async-hooks context propagation
 * surviving the trip into a logger callback.
 *
 * Note for future work: Effect log records are NOT exported over OTLP. If that
 * becomes wanted, `@effect/opentelemetry`'s `OtelLogger` module is the bridge — that is why @opentelemetry/sdk-logs
 * and @opentelemetry/api-logs are dependencies despite nothing importing them yet.
 */

import {
  Cause,
  Context,
  Layer,
  Logger,
  type LogLevel,
  Option,
  References,
  Tracer,
} from "effect";

import { SERVICE_NAME } from "@/lib/observability/service-name";

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Most call sites log `Effect.log("Something happened", { formId, uuid })`, which
 * arrives here as an array. Splitting it means the payload lands in `fields` as
 * real JSON keys instead of being flattened into the message text, which is the
 * difference between a searchable log and a string.
 */
const splitMessage = (
  message: unknown,
): { msg: string; fields: Record<string, unknown>; extra: unknown[] } => {
  const parts = Array.isArray(message) ? message : [message];
  const fields: Record<string, unknown> = {};
  const extra: unknown[] = [];
  let msg: string | undefined;

  for (const part of parts) {
    if (msg === undefined && typeof part === "string") {
      msg = part;
    } else if (isPlainRecord(part)) {
      Object.assign(fields, part);
    } else if (part !== undefined) {
      extra.push(part);
    }
  }

  return { msg: msg ?? "", fields, extra };
};

const structuredLogger = Logger.make<unknown, void>((options) => {
  const { msg, fields, extra } = splitMessage(options.message);

  // Effect's log annotations (Effect.annotateLogs) belong with the payload.
  Object.assign(fields, options.fiber.getRef(References.CurrentLogAnnotations));

  const span = Context.getOption(options.fiber.context, Tracer.ParentSpan);

  const record: Record<string, unknown> = {
    ts: options.date.toISOString(),
    // v3 labels (INFO, WARN, ERROR); v4 levels are "Info", "Warn", "Error".
    level: options.logLevel.toUpperCase(),
    msg,
    service: SERVICE_NAME,
    fiber: `#${String(options.fiber.id)}`,
  };

  if (Option.isSome(span)) {
    record.trace_id = span.value.traceId;
    record.span_id = span.value.spanId;
  }

  if (Object.keys(fields).length > 0) {
    record.fields = fields;
  }

  if (extra.length > 0) {
    record.extra = extra;
  }

  // Without this, a logged failure arrives as "[ERROR] something failed" with the
  // actual error and stack discarded.
  if (options.cause.reasons.length > 0) {
    record.cause = Cause.pretty(options.cause);
  }

  globalThis.console.log(JSON.stringify(record));
});

const LOG_LEVELS: Record<string, LogLevel.LogLevel> = {
  all: "All",
  trace: "Trace",
  debug: "Debug",
  info: "Info",
  warn: "Warn",
  warning: "Warn",
  error: "Error",
  fatal: "Fatal",
  none: "None",
  off: "None",
};

const minimumLogLevel: LogLevel.LogLevel =
  LOG_LEVELS[(process.env.LOG_LEVEL ?? "").toLowerCase()] ?? "Info";

/**
 * JSON in production because a machine reads it; pretty in development because a
 * human does. The pretty logger keeps annotations and causes, so nothing is lost
 * locally beyond the explicit trace IDs — and locally the Jaeger UI is right there.
 */
const logger =
  process.env.NODE_ENV === "production"
    ? structuredLogger
    : Logger.consolePretty();

/**
 * Replaces the whole logger set, so tracerLogger is listed explicitly: it is what
 * attaches log lines to the current span as span events.
 */
export const StructuredLogLayer = Layer.merge(
  Logger.layer([logger, Logger.tracerLogger]),
  Layer.succeed(References.MinimumLogLevel, minimumLogLevel),
);
