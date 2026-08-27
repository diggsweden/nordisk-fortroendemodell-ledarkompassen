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
 * FiberRefs does not depend on async-hooks context propagation surviving the trip
 * into a logger callback.
 *
 * Note for future work: Effect log records are NOT exported over OTLP. If that
 * becomes wanted, `@effect/opentelemetry`'s `Logger.layerLoggerAdd` plus
 * `Logger.layerLoggerProvider` is the bridge — that is why @opentelemetry/sdk-logs
 * and @opentelemetry/api-logs are dependencies despite nothing importing them yet.
 */

import {
  Cause,
  Context,
  FiberId,
  FiberRef,
  FiberRefs,
  Layer,
  Logger,
  LogLevel,
  Option,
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
  for (const [key, value] of options.annotations) {
    fields[key] = value;
  }

  const span = Context.getOption(
    FiberRefs.getOrDefault(options.context, FiberRef.currentContext),
    Tracer.ParentSpan,
  );

  const record: Record<string, unknown> = {
    ts: options.date.toISOString(),
    level: options.logLevel.label,
    msg,
    service: SERVICE_NAME,
    fiber: FiberId.threadName(options.fiberId),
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
  if (!Cause.isEmpty(options.cause)) {
    record.cause = Cause.pretty(options.cause);
  }

  globalThis.console.log(JSON.stringify(record));
});

const LOG_LEVELS: Record<string, LogLevel.Literal> = {
  all: "All",
  trace: "Trace",
  debug: "Debug",
  info: "Info",
  warn: "Warning",
  warning: "Warning",
  error: "Error",
  fatal: "Fatal",
  none: "None",
  off: "None",
};

const minimumLogLevel = LogLevel.fromLiteral(
  LOG_LEVELS[(process.env.LOG_LEVEL ?? "").toLowerCase()] ?? "Info",
);

/**
 * JSON in production because a machine reads it; pretty in development because a
 * human does. The pretty logger keeps annotations and causes, so nothing is lost
 * locally beyond the explicit trace IDs — and locally the Jaeger UI is right there.
 */
const logger =
  process.env.NODE_ENV === "production"
    ? structuredLogger
    : Logger.prettyLogger();

export const StructuredLogLayer = Layer.merge(
  Logger.replace(Logger.defaultLogger, logger),
  Logger.minimumLogLevel(minimumLogLevel),
);
