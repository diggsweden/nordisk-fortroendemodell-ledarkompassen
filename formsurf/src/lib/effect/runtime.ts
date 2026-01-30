/**
 * Application runtime for Effect programs.
 *
 * This ManagedRuntime is shared across the application.
 */

import { Layer, ManagedRuntime } from "effect";

import { AppLayer } from "./services";
import { TracingLayer } from "./tracing";

const AppLayerWithTracing = TracingLayer.pipe(Layer.provideMerge(AppLayer));

export const appRuntime = ManagedRuntime.make(AppLayerWithTracing);
