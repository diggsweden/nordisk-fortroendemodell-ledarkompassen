import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import {
  announcementText,
  markdownToSpeech,
} from "@/lib/chat/announcement-text";

describe("markdownToSpeech", () => {
  it("drops emphasis and strong markers but keeps the words", () => {
    expect(
      markdownToSpeech("This is **bold** and *italic* and ***both***"),
    ).toBe("This is bold and italic and both");
  });

  it("drops heading, quote and bullet markers", () => {
    expect(
      markdownToSpeech("## Riskbedömning\n\n- första\n- andra\n\n> citat"),
    ).toBe("Riskbedömning\n\nförsta\nandra\n\ncitat");
  });

  it("keeps link text and discards the URL", () => {
    expect(markdownToSpeech("See [the guide](https://example.com/a) now")).toBe(
      "See the guide now",
    );
  });

  it("keeps image alt text", () => {
    expect(markdownToSpeech("![ett diagram](/a.png)")).toBe("ett diagram");
  });

  it("keeps code but drops fences and backticks", () => {
    expect(
      markdownToSpeech("Run `pnpm test`:\n\n```bash\npnpm test\n```"),
    ).toBe("Run pnpm test:\n\npnpm test");
  });

  it("keeps ordered list numbering, which carries meaning", () => {
    expect(markdownToSpeech("1. first\n2. second")).toBe("1. first\n2. second");
  });
});

describe("announcementText", () => {
  const message = (parts: UIMessage["parts"]): UIMessage =>
    ({ id: "m1", role: "assistant", parts }) as UIMessage;

  it("joins every text part into one utterance", () => {
    expect(
      announcementText(
        message([
          { type: "text", text: "Första delen." },
          { type: "text", text: "Andra delen." },
        ]),
      ),
    ).toBe("Första delen.\n\nAndra delen.");
  });

  it("ignores non-text parts", () => {
    expect(
      announcementText(
        message([
          { type: "reasoning", text: "internal" },
          { type: "text", text: "Svaret." },
        ]),
      ),
    ).toBe("Svaret.");
  });

  it("returns an empty string when there is nothing to speak", () => {
    expect(announcementText(message([{ type: "reasoning", text: "x" }]))).toBe(
      "",
    );
  });
});
