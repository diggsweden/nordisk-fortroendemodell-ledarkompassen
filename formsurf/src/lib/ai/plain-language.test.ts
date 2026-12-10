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
  it("gives a language without a guide the generic rules alone", () => {
    for (const locale of ["sv", "en", "da", "fi", "is"]) {
      const block = buildPlainLanguagePrompt({ locale, channel: "report" });
      expect(block).toContain("## Plain language");
      expect(block).toContain("Write plain language:");
      expect(block).not.toContain("Build sentences like this");
      expect(block).not.toContain("Use the everyday word");
      expect(block).not.toContain("Norwegian");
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

describe("claims: attributed", () => {
  const ATTRIBUTED = { instructions: "never", claims: "attributed" } as const;

  it("tells a report that attribution and hedges are content, and leaves chat and other policies alone", () => {
    const rule = "are content, never filler or a qualifier to cut";
    expect(
      buildPlainLanguagePrompt({
        locale: "no",
        channel: "report",
        policy: ATTRIBUTED,
      }),
    ).toContain(rule);
    expect(
      buildPlainLanguagePrompt({
        locale: "no",
        channel: "chat",
        policy: ATTRIBUTED,
      }),
    ).not.toContain(rule);
    expect(
      buildPlainLanguagePrompt({
        locale: "no",
        channel: "report",
        policy: NEVER,
      }),
    ).not.toContain(rule);
  });

  it("keeps the wording of an answer out of reach of the shortening rules", () => {
    const prompt = buildPlainLanguagePrompt({
      locale: "sv",
      channel: "report",
      policy: ATTRIBUTED,
    });
    expect(prompt).toContain(
      "never trade the wording of an answer for a shorter or more everyday word that says something else",
    );
    expect(prompt).toContain("or an answer that was neither a yes nor a no");
  });
});

describe("plain language in the report prompts", () => {
  it("sets the block before the HCG register, with attribution kept as content", () => {
    const prompt = buildAnalysisSystemPrompt("no");
    const block = prompt.indexOf("## Plain language");
    expect(block).toBeGreaterThan(-1);
    expect(block).toBeLessThan(prompt.indexOf("Required openers for claims"));
    expect(prompt).toContain("are content, never filler or a qualifier to cut");
  });

  it("reaches the HCG writer in every language, with instructions forbidden, and never the repairer or reviewer", () => {
    expect(buildAnalysisSystemPrompt("no")).toContain(
      "Never instruct or command the reader",
    );
    expect(buildAnalysisSystemPrompt("sv")).toContain("## Plain language");
    expect(buildRepairSystemPrompt("no")).not.toContain("## Plain language");
    expect(buildReviewSystemPrompt("no")).not.toContain("Plain");
  });

  it("reaches every AI risk generation call in every language, with recommendations allowed", () => {
    expect(languageInstruction("no")).toContain("When you recommend an action");
    expect(languageInstruction("sv")).toContain("## Plain language");
  });
});
