import { describe, expect, it } from "vitest";

import { classifyChatError } from "./classify-error";

describe("classifyChatError", () => {
  it("returns contextOverflow key for 'context length' message", () => {
    const error = new Error(
      "Prompt contains 288358 tokens, too large for model with 262144 maximum context length",
    );
    expect(classifyChatError(error)).toBe("errors.contextOverflow");
  });

  it("returns contextOverflow key for 'too large' message", () => {
    const error = new Error("Request payload too large");
    expect(classifyChatError(error)).toBe("errors.contextOverflow");
  });

  it("matches context-overflow phrasing case-insensitively", () => {
    const error = new Error("CONTEXT LENGTH EXCEEDED");
    expect(classifyChatError(error)).toBe("errors.contextOverflow");
  });

  it("returns streamFailed key for unknown error", () => {
    const error = new Error("Connection reset by peer");
    expect(classifyChatError(error)).toBe("errors.streamFailed");
  });

  it("returns streamFailed key when input is not an Error", () => {
    expect(classifyChatError("plain string")).toBe("errors.streamFailed");
    expect(classifyChatError(null)).toBe("errors.streamFailed");
    expect(classifyChatError(undefined)).toBe("errors.streamFailed");
  });
});
