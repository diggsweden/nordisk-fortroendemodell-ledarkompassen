import { describe, expect, it } from "vitest";

import {
  buildRegisterPrompt,
  CLIENT_EXAMPLES,
  registerReminder,
} from "./analysis-register";

describe("buildRegisterPrompt", () => {
  it("carries the rules, the target-language openers and word list, and the client's examples", () => {
    const prompt = buildRegisterPrompt("sv");
    expect(prompt).toContain("Era svar tyder på");
    const required = prompt.match(
      /Required openers[^:]*: (.*?)\. The not-shown/,
    )?.[1];
    expect(required).toContain("Era svar tyder på att");
    expect(required).not.toContain("Det framgår inte av era svar om");
    expect(prompt).toContain(
      'The not-shown opener ("Det framgår inte av era svar om …") belongs only',
    );
    expect(prompt).toContain("betydande");
    expect(prompt).toContain(CLIENT_EXAMPLES[0].before);
    expect(prompt).toContain(CLIENT_EXAMPLES[0].after);
  });

  it("always includes the English list, so unlisted locales still get a register", () => {
    const prompt = buildRegisterPrompt("fi");
    expect(prompt).toContain("significant");
    expect(prompt).toContain("Your answers suggest");
  });
});

describe("registerReminder", () => {
  it("pairs the most-violated words with what to write instead", () => {
    const reminder = registerReminder("sv");
    expect(reminder).toContain("det saknas");
    expect(reminder).toContain("vad ni svarat");
    // "det saknas" is not answered with the not-shown phrase: that is the
    // shape the review gate rejects over an answered or never-asked question.
    // The phrase survives only as the answer to an inference from a blank.
    expect(reminder).not.toMatch(
      /"det saknas[^;]*det framgår inte av era svar/,
    );
    expect(reminder).toContain("skala upp");
  });

  it("falls back to the English pairs for locales without their own", () => {
    expect(registerReminder("fi")).toContain("lacks");
  });
});
