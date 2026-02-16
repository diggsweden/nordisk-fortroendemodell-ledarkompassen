/**
 * Minimal Effect logger for stdout.
 *
 * The default Effect logger is verbose (timestamps, fiber IDs, spans, etc.).
 * This replaces it with a simple `[LEVEL] message` format for stdout,
 * while OTel-correlated log records are still exported by the tracing layer.
 */

import { Layer, Logger } from "effect";

const simpleLogger = Logger.make(({ logLevel, message }) => {
  const args = Array.isArray(message) ? message : [message];
  globalThis.console.log(`[${logLevel.label}]`, ...args);
});

export const SimpleLogLayer = Logger.replace(
  Logger.defaultLogger,
  simpleLogger,
);

export const SimpleLogLive = Layer.empty.pipe(
  Layer.provideMerge(SimpleLogLayer),
);
