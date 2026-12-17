import { describe, expect, it } from "vitest";

import { toScriptLiteral } from "./inline-script";

describe("toScriptLiteral", () => {
  it("escapes every '<' in the JSON encoding", () => {
    expect(toScriptLiteral("</script><!--")).toBe(
      '"\\u003c/script>\\u003c!--"',
    );
    expect(toScriptLiteral({ "<k": "<v" })).toBe('{"\\u003ck":"\\u003cv"}');
  });

  it("emits `undefined` for values JSON cannot represent", () => {
    expect(toScriptLiteral(undefined)).toBe("undefined");
    expect(toScriptLiteral(() => 1)).toBe("undefined");
    expect(toScriptLiteral(Symbol("x"))).toBe("undefined");
  });
});
