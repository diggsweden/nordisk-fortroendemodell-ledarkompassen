import { type Span, trace } from "@opentelemetry/api";
import { Context, Effect, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { runWithServices, withRequestSpan } from "./request-span";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const SPAN_ID = "b7ad6b7169203331";

const activeSpan = (traceFlags: number) =>
  ({
    spanContext: () => ({ traceId: TRACE_ID, spanId: SPAN_ID, traceFlags }),
  }) as unknown as Span;

describe("withRequestSpan", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parents the program on the active request span", async () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(activeSpan(1));

    const parent = await Effect.runPromise(
      withRequestSpan(Effect.currentParentSpan),
    );

    expect(parent.traceId).toBe(TRACE_ID);
    expect(parent.spanId).toBe(SPAN_ID);
    expect(parent.sampled).toBe(true);
  });

  it("puts spans opened inside the program in the request's trace", async () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(activeSpan(1));

    const span = await Effect.runPromise(
      withRequestSpan(Effect.currentSpan.pipe(Effect.withSpan("inner"))),
    );

    expect(span.traceId).toBe(TRACE_ID);
  });

  it("reads the span when called, not when the program runs", async () => {
    const spy = vi.spyOn(trace, "getActiveSpan").mockReturnValue(activeSpan(1));
    const program = withRequestSpan(Effect.currentParentSpan);
    spy.mockReturnValue(undefined);

    const parent = await Effect.runPromise(program);

    expect(parent.spanId).toBe(SPAN_ID);
  });

  it("carries the unsampled flag", async () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(activeSpan(0));

    const parent = await Effect.runPromise(
      withRequestSpan(Effect.currentParentSpan),
    );

    expect(parent.sampled).toBe(false);
  });

  it("leaves the program unchanged without an active span", async () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(undefined);

    const parent = await Effect.runPromise(
      withRequestSpan(Effect.currentParentSpan.pipe(Effect.option)),
    );

    expect(Option.isNone(parent)).toBe(true);
  });
});

describe("runWithServices", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parents on the span active when the callback fires", async () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(activeSpan(1));

    const parent = await runWithServices(Context.empty())(
      Effect.currentParentSpan,
    );

    expect(parent.spanId).toBe(SPAN_ID);
  });
});
