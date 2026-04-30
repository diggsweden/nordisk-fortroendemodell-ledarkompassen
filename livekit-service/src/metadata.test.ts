import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseParticipantMetadata } from "./metadata.ts";

describe("parseParticipantMetadata", () => {
  it("parses valid metadata with all fields including systemPromptExtension", () => {
    const input = JSON.stringify({
      formId: "risk-assessment",
      locale: "sv-SE",
      availableFields: ["field1", "field2"],
      systemPromptExtension: "Extra instructions here.",
    });

    const result = parseParticipantMetadata(input);

    assert.ok(result !== null);
    assert.equal(result.formId, "risk-assessment");
    assert.equal(result.locale, "sv-SE");
    assert.deepEqual(result.availableFields, ["field1", "field2"]);
    assert.equal(result.systemPromptExtension, "Extra instructions here.");
  });

  it("parses valid metadata without optional systemPromptExtension", () => {
    const input = JSON.stringify({
      formId: "risk-assessment",
      locale: "en",
      availableFields: [],
    });

    const result = parseParticipantMetadata(input);

    assert.ok(result !== null);
    assert.equal(result.formId, "risk-assessment");
    assert.equal(result.locale, "en");
    assert.deepEqual(result.availableFields, []);
    assert.equal(result.systemPromptExtension, undefined);
  });

  it("returns null for undefined input", () => {
    const result = parseParticipantMetadata(undefined);
    assert.equal(result, null);
  });

  it("returns null for empty string", () => {
    const result = parseParticipantMetadata("");
    assert.equal(result, null);
  });

  it("returns null for invalid JSON", () => {
    const result = parseParticipantMetadata("{not valid json}");
    assert.equal(result, null);
  });

  it("returns null when formId is missing", () => {
    const input = JSON.stringify({
      locale: "sv-SE",
      availableFields: ["field1"],
    });
    const result = parseParticipantMetadata(input);
    assert.equal(result, null);
  });

  it("returns null when locale is missing", () => {
    const input = JSON.stringify({
      formId: "risk-assessment",
      availableFields: ["field1"],
    });
    const result = parseParticipantMetadata(input);
    assert.equal(result, null);
  });

  it("returns null when availableFields is missing", () => {
    const input = JSON.stringify({
      formId: "risk-assessment",
      locale: "sv-SE",
    });
    const result = parseParticipantMetadata(input);
    assert.equal(result, null);
  });

  it("returns null when formId is not a string", () => {
    const input = JSON.stringify({
      formId: 42,
      locale: "sv-SE",
      availableFields: [],
    });
    const result = parseParticipantMetadata(input);
    assert.equal(result, null);
  });

  it("returns null when availableFields is not an array", () => {
    const input = JSON.stringify({
      formId: "risk-assessment",
      locale: "sv-SE",
      availableFields: "not-an-array",
    });
    const result = parseParticipantMetadata(input);
    assert.equal(result, null);
  });
});
