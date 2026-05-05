import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildChatApiHttpError,
  formatToolErrorResult,
  parseFormsurfSseStream,
} from "./formsurf-llm.ts";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a `ReadableStream<Uint8Array>` from raw SSE bytes for testing. */
function sseStream(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/** Encode an array of UI message chunks as SSE `data: …` events. */
function encodeChunks(chunks: ReadonlyArray<Record<string, unknown>>): string {
  const lines = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`);
  return `${lines.join("")}data: [DONE]\n\n`;
}

// ---------------------------------------------------------------------------
// buildChatApiHttpError
// ---------------------------------------------------------------------------

describe("buildChatApiHttpError", () => {
  it("returns an Error whose message contains the status code", () => {
    const err = buildChatApiHttpError(503);
    assert.ok(err instanceof Error);
    assert.equal(err.message, "formsurf chat api error: HTTP 503");
  });

  it("does not embed any response body in the message (Phase 5 redaction)", () => {
    const err = buildChatApiHttpError(500);
    // Sanity: caller-supplied body content must not leak into the message.
    assert.ok(!err.message.includes("body"));
    assert.ok(!err.message.includes("error_text"));
    assert.ok(!err.message.includes("stack"));
    assert.equal(err.message.split(":").length, 2);
  });
});

// ---------------------------------------------------------------------------
// formatToolErrorResult
// ---------------------------------------------------------------------------

describe("formatToolErrorResult", () => {
  it("uses the Error's name (not message) when given a real Error", () => {
    const result = formatToolErrorResult(new TypeError("user input was bad"));
    assert.equal(result, "Error: TypeError");
    assert.ok(!result.includes("user input"));
  });

  it("uses the constructor name for custom Error subclasses", () => {
    class RpcTimeoutError extends Error {
      override name = "RpcTimeoutError";
    }
    const result = formatToolErrorResult(new RpcTimeoutError("took 30s"));
    assert.equal(result, "Error: RpcTimeoutError");
  });

  it("falls back to 'Unknown error' for non-Error values", () => {
    assert.equal(formatToolErrorResult("a string"), "Error: Unknown error");
    assert.equal(formatToolErrorResult(42), "Error: Unknown error");
    assert.equal(formatToolErrorResult(null), "Error: Unknown error");
    assert.equal(formatToolErrorResult(undefined), "Error: Unknown error");
    assert.equal(formatToolErrorResult({}), "Error: Unknown error");
  });
});

// ---------------------------------------------------------------------------
// parseFormsurfSseStream
// ---------------------------------------------------------------------------

describe("parseFormsurfSseStream", () => {
  it("emits text-deltas via the callback and returns the messageId from start", async () => {
    const sse = encodeChunks([
      { type: "start", messageId: "msg-42" },
      { type: "text-delta", id: "t1", delta: "Hello" },
      { type: "text-delta", id: "t1", delta: " world" },
      { type: "text-delta", id: "t1", delta: "!" },
    ]);

    const deltas: string[] = [];
    const result = await parseFormsurfSseStream(sseStream(sse), (delta) => {
      deltas.push(delta);
    });

    assert.deepEqual(deltas, ["Hello", " world", "!"]);
    assert.equal(result.messageId, "msg-42");
    assert.deepEqual(result.clientToolCalls, []);
  });

  it("collects pending tool calls and surfaces only client-side ones", async () => {
    const sse = encodeChunks([
      { type: "start", messageId: "msg-7" },
      {
        type: "tool-input-available",
        toolCallId: "tc-server",
        toolName: "searchKnowledge",
        input: { query: "what is GDPR" },
      },
      {
        type: "tool-output-available",
        toolCallId: "tc-server",
        output: { hits: [] },
      },
      {
        type: "tool-input-available",
        toolCallId: "tc-client",
        toolName: "editFields",
        input: { fieldId: "name", value: "Alice" },
      },
    ]);

    const result = await parseFormsurfSseStream(sseStream(sse), () => {});

    assert.equal(result.messageId, "msg-7");
    assert.equal(result.clientToolCalls.length, 1);
    const [clientCall] = result.clientToolCalls;
    assert.ok(clientCall);
    assert.equal(clientCall.toolCallId, "tc-client");
    assert.equal(clientCall.name, "editFields");
    assert.deepEqual(clientCall.arguments, {
      fieldId: "name",
      value: "Alice",
    });
  });

  it("returns null messageId when no start chunk is sent", async () => {
    const sse = encodeChunks([
      { type: "text-delta", id: "t1", delta: "lonely" },
    ]);

    const deltas: string[] = [];
    const result = await parseFormsurfSseStream(sseStream(sse), (delta) => {
      deltas.push(delta);
    });

    assert.deepEqual(deltas, ["lonely"]);
    assert.equal(result.messageId, null);
  });

  it("ignores unparseable chunks without throwing", async () => {
    const sse = [
      "data: not-valid-json\n\n",
      `data: ${JSON.stringify({ type: "start", messageId: "msg-x" })}\n\n`,
      `data: ${JSON.stringify({ type: "text-delta", id: "t1", delta: "ok" })}\n\n`,
      "data: [DONE]\n\n",
    ].join("");

    const deltas: string[] = [];
    const result = await parseFormsurfSseStream(sseStream(sse), (delta) => {
      deltas.push(delta);
    });

    assert.deepEqual(deltas, ["ok"]);
    assert.equal(result.messageId, "msg-x");
  });

  it("returns empty results for an empty stream", async () => {
    const result = await parseFormsurfSseStream(
      sseStream("data: [DONE]\n\n"),
      () => {},
    );
    assert.deepEqual(result.clientToolCalls, []);
    assert.equal(result.messageId, null);
  });
});
