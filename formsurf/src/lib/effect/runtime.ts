/**
 * Application runtime for Effect programs.
 *
 * This ManagedRuntime is shared across the application.
 */

import { Layer, ManagedRuntime } from "effect";

import { SimpleLogLayer } from "./logger";
import { AppLayer } from "./services";
import { TracingLayer } from "./tracing";

const AppLayerWithTracing = TracingLayer.pipe(
  Layer.provideMerge(AppLayer),
  Layer.provideMerge(SimpleLogLayer),
);

export const appRuntime = ManagedRuntime.make(AppLayerWithTracing);
