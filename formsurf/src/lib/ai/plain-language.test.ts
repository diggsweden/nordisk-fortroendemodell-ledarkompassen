import { describe, expect, it } from "vitest";
import { languageInstruction } from "@/forms/ai-risk-assessment/section-prompts";
import {
  buildAnalysisSystemPrompt,
  buildRepairSystemPrompt,
  buildReviewSystemPrompt,
} from "@/forms/hcg-self-assessment/analysis-prompts";
import { buildPlainLanguagePrompt } from "./plain-language";

const NEVER = { instructions: "never" } as const;
const ALLOWED = { instructions: "allowed" } as const;

describe("buildPlainLanguagePrompt", () => {
  it("is off for locales without a guide yet", () => {
    for (const locale of ["sv", "en", "da", "fi", "is"]) {
      expect(
        buildPlainLanguagePrompt({ locale, channel: "report" }),
      ).toBeNull();
    }
  });

  it("gives a Norwegian report every rule, the examples and Kansellisten", () => {
    const block = buildPlainLanguagePrompt({ locale: "no", channel: "report" });
    expect(block).toContain("Norwegian bokmål");
    expect(block).toContain("Build sentences like this:");
    expect(block).toContain("Saken ble drøftet");
    expect(block).toContain("i medhold av → etter, med hjemmel i");
    expect(block).toContain("Summarise legal text");
  });

  it("gives chat the compact rules and the word list, without examples", () => {
    const block = buildPlainLanguagePrompt({ locale: "no", channel: "chat" });
    expect(block).not.toContain("Build sentences like this:");
    expect(block).not.toContain("Summarise legal text");
    expect(block).toContain('Address the user as "du"');
    expect(block).toContain("nynorsk");
    expect(block).toContain("i medhold av → etter, med hjemmel i");
  });

  it("forbids instructions only where the form's policy says never", () => {
    const never = buildPlainLanguagePrompt({
      locale: "no",
      channel: "chat",
      policy: NEVER,
    });
    const allowed = buildPlainLanguagePrompt({
      locale: "no",
      channel: "chat",
      policy: ALLOWED,
    });
    expect(never).toContain("Never tell the organisation what it should do");
    expect(never).toContain("is help, not advice");
    expect(never).not.toContain("never open a sentence with an imperative");
    expect(allowed).not.toContain("Never tell the organisation");
    expect(allowed).toContain("When you recommend an action");
  });
});

describe("plain language in the report prompts", () => {
  it("reaches the HCG writer in Norwegian only, with instructions forbidden, and never the repairer or reviewer", () => {
    expect(buildAnalysisSystemPrompt("no")).toContain(
      "Never instruct or command the reader",
    );
    expect(buildAnalysisSystemPrompt("sv")).not.toContain("## Plain language");
    expect(buildRepairSystemPrompt("no")).not.toContain("## Plain language");
    expect(buildReviewSystemPrompt()).not.toContain("Plain");
  });

  it("reaches every AI risk generation call in Norwegian, with recommendations allowed", () => {
    expect(languageInstruction("no")).toContain("When you recommend an action");
    expect(languageInstruction("sv")).not.toContain("## Plain language");
  });
});
