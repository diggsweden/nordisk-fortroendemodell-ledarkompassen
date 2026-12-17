import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  createConditionalSchema,
  evaluateCondition,
  getDependentFields,
  getVisibleFields,
  isFieldVisible,
} from "./conditional";
import { type FieldCondition, formRegistry } from "./types";

describe("evaluateCondition", () => {
  describe("equals operator", () => {
    it("returns true for exact string match", () => {
      const condition: FieldCondition = {
        dependsOn: "role",
        operator: "equals",
        value: "admin",
      };
      expect(evaluateCondition(condition, { role: "admin" })).toBe(true);
    });

    it("returns false for non-match", () => {
      const condition: FieldCondition = {
        dependsOn: "role",
        operator: "equals",
        value: "admin",
      };
      expect(evaluateCondition(condition, { role: "user" })).toBe(false);
    });

    it("returns true for exact number match", () => {
      const condition: FieldCondition = {
        dependsOn: "count",
        operator: "equals",
        value: 5,
      };
      expect(evaluateCondition(condition, { count: 5 })).toBe(true);
    });

    it("returns false for type mismatch", () => {
      const condition: FieldCondition = {
        dependsOn: "count",
        operator: "equals",
        value: "5",
      };
      expect(evaluateCondition(condition, { count: 5 })).toBe(false);
    });
  });

  describe("notEquals operator", () => {
    it("returns true when values differ", () => {
      const condition: FieldCondition = {
        dependsOn: "status",
        operator: "notEquals",
        value: "inactive",
      };
      expect(evaluateCondition(condition, { status: "active" })).toBe(true);
    });

    it("returns false when values match", () => {
      const condition: FieldCondition = {
        dependsOn: "status",
        operator: "notEquals",
        value: "active",
      };
      expect(evaluateCondition(condition, { status: "active" })).toBe(false);
    });
  });

  describe("contains operator", () => {
    it("returns true for string substring", () => {
      const condition: FieldCondition = {
        dependsOn: "email",
        operator: "contains",
        value: "@example",
      };
      expect(evaluateCondition(condition, { email: "test@example.com" })).toBe(
        true,
      );
    });

    it("returns false when substring not found", () => {
      const condition: FieldCondition = {
        dependsOn: "email",
        operator: "contains",
        value: "@other",
      };
      expect(evaluateCondition(condition, { email: "test@example.com" })).toBe(
        false,
      );
    });

    it("returns true for array includes", () => {
      const condition: FieldCondition = {
        dependsOn: "tags",
        operator: "contains",
        value: "featured",
      };
      expect(
        evaluateCondition(condition, { tags: ["new", "featured", "sale"] }),
      ).toBe(true);
    });

    it("returns false when array does not include value", () => {
      const condition: FieldCondition = {
        dependsOn: "tags",
        operator: "contains",
        value: "archived",
      };
      expect(
        evaluateCondition(condition, { tags: ["new", "featured", "sale"] }),
      ).toBe(false);
    });

    it("returns false for non-string, non-array types", () => {
      const condition: FieldCondition = {
        dependsOn: "count",
        operator: "contains",
        value: "1",
      };
      expect(evaluateCondition(condition, { count: 123 })).toBe(false);
    });
  });

  describe("isEmpty operator", () => {
    it("returns true for null", () => {
      const condition: FieldCondition = {
        dependsOn: "value",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { value: null })).toBe(true);
    });

    it("returns true for undefined", () => {
      const condition: FieldCondition = {
        dependsOn: "value",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { value: undefined })).toBe(true);
    });

    it("returns true for missing field", () => {
      const condition: FieldCondition = {
        dependsOn: "value",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, {})).toBe(true);
    });

    it("returns true for empty string", () => {
      const condition: FieldCondition = {
        dependsOn: "name",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { name: "" })).toBe(true);
    });

    it("returns true for whitespace-only string", () => {
      const condition: FieldCondition = {
        dependsOn: "name",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { name: "   " })).toBe(true);
    });

    it("returns true for empty array", () => {
      const condition: FieldCondition = {
        dependsOn: "items",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { items: [] })).toBe(true);
    });

    it("returns false for non-empty string", () => {
      const condition: FieldCondition = {
        dependsOn: "name",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { name: "John" })).toBe(false);
    });

    it("returns false for non-empty array", () => {
      const condition: FieldCondition = {
        dependsOn: "items",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { items: ["a"] })).toBe(false);
    });

    it("returns false for number zero (not empty)", () => {
      const condition: FieldCondition = {
        dependsOn: "count",
        operator: "isEmpty",
      };
      expect(evaluateCondition(condition, { count: 0 })).toBe(false);
    });
  });

  describe("isNotEmpty operator", () => {
    it("returns true for non-empty string", () => {
      const condition: FieldCondition = {
        dependsOn: "name",
        operator: "isNotEmpty",
      };
      expect(evaluateCondition(condition, { name: "John" })).toBe(true);
    });

    it("returns false for empty string", () => {
      const condition: FieldCondition = {
        dependsOn: "name",
        operator: "isNotEmpty",
      };
      expect(evaluateCondition(condition, { name: "" })).toBe(false);
    });

    it("returns false for null", () => {
      const condition: FieldCondition = {
        dependsOn: "value",
        operator: "isNotEmpty",
      };
      expect(evaluateCondition(condition, { value: null })).toBe(false);
    });
  });

  describe("default case", () => {
    it("returns true for unknown operator", () => {
      const condition = {
        dependsOn: "field",
        operator: "unknownOperator" as FieldCondition["operator"],
        value: "test",
      };
      expect(evaluateCondition(condition, { field: "anything" })).toBe(true);
    });
  });
});

describe("getVisibleFields", () => {
  it("returns all fields when no conditions", () => {
    const nameField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "name",
    });
    const emailField = z.string().register(formRegistry, {
      inputType: "email",
      labelKey: "email",
    });

    const schema = z.object({
      name: nameField,
      email: emailField,
    });

    const visible = getVisibleFields(schema, {});
    expect(visible).toContain("name");
    expect(visible).toContain("email");
  });

  it("filters out fields with unmet conditions", () => {
    const roleField = z.string().register(formRegistry, {
      inputType: "select",
      labelKey: "role",
      options: [
        { value: "user", labelKey: "user" },
        { value: "admin", labelKey: "admin" },
      ],
    });
    const adminCodeField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "adminCode",
      condition: {
        dependsOn: "role",
        operator: "equals",
        value: "admin",
      },
    });

    const schema = z.object({
      role: roleField,
      adminCode: adminCodeField,
    });

    // When role is "user", adminCode should be hidden
    const visibleForUser = getVisibleFields(schema, { role: "user" });
    expect(visibleForUser).toContain("role");
    expect(visibleForUser).not.toContain("adminCode");

    // When role is "admin", adminCode should be visible
    const visibleForAdmin = getVisibleFields(schema, { role: "admin" });
    expect(visibleForAdmin).toContain("role");
    expect(visibleForAdmin).toContain("adminCode");
  });
});

describe("isFieldVisible", () => {
  it("returns true when no condition", () => {
    const field = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "name",
    });

    expect(isFieldVisible(field, {})).toBe(true);
  });

  it("returns true when condition is met", () => {
    const field = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "details",
      condition: {
        dependsOn: "showDetails",
        operator: "equals",
        value: true,
      },
    });

    expect(isFieldVisible(field, { showDetails: true })).toBe(true);
  });

  it("returns false when condition is not met", () => {
    const field = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "details",
      condition: {
        dependsOn: "showDetails",
        operator: "equals",
        value: true,
      },
    });

    expect(isFieldVisible(field, { showDetails: false })).toBe(false);
  });
});

describe("getDependentFields", () => {
  it("finds fields that depend on a given field via condition", () => {
    const countryField = z.string().register(formRegistry, {
      inputType: "select",
      labelKey: "country",
      options: [{ value: "us", labelKey: "US" }],
    });
    const stateField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "state",
      condition: {
        dependsOn: "country",
        operator: "equals",
        value: "us",
      },
    });
    const cityField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "city",
    });

    const schema = z.object({
      country: countryField,
      state: stateField,
      city: cityField,
    });

    const dependents = getDependentFields(schema, "country");
    expect(dependents).toContain("state");
    expect(dependents).not.toContain("city");
    expect(dependents).not.toContain("country");
  });

  it("finds fields that depend via dependencies array", () => {
    const priceField = z.number().register(formRegistry, {
      inputType: "number",
      labelKey: "price",
    });
    const taxField = z.number().register(formRegistry, {
      inputType: "number",
      labelKey: "tax",
      dependencies: ["price"],
    });

    const schema = z.object({
      price: priceField,
      tax: taxField,
    });

    const dependents = getDependentFields(schema, "price");
    expect(dependents).toContain("tax");
  });

  it("returns empty array when no dependents", () => {
    const nameField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "name",
    });
    const ageField = z.number().register(formRegistry, {
      inputType: "number",
      labelKey: "age",
    });

    const schema = z.object({
      name: nameField,
      age: ageField,
    });

    const dependents = getDependentFields(schema, "name");
    expect(dependents).toEqual([]);
  });

  it("does not duplicate fields in result", () => {
    const sourceField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "source",
    });
    // Field depends on source via both condition AND dependencies
    const derivedField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "derived",
      dependencies: ["source"],
      condition: {
        dependsOn: "source",
        operator: "isNotEmpty",
      },
    });

    const schema = z.object({
      source: sourceField,
      derived: derivedField,
    });

    const dependents = getDependentFields(schema, "source");
    expect(dependents).toHaveLength(1);
    expect(dependents).toContain("derived");
  });
});

describe("createConditionalSchema", () => {
  it("makes hidden fields optional", () => {
    const roleField = z.string().register(formRegistry, {
      inputType: "select",
      labelKey: "role",
      options: [
        { value: "user", labelKey: "user" },
        { value: "admin", labelKey: "admin" },
      ],
    });
    const adminCodeField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "adminCode",
      condition: {
        dependsOn: "role",
        operator: "equals",
        value: "admin",
      },
    });

    const schema = z.object({
      role: roleField,
      adminCode: adminCodeField,
    });

    // When role is "user", adminCode should be optional
    const conditionalSchema = createConditionalSchema(schema, { role: "user" });

    // Should parse successfully without adminCode
    const result = conditionalSchema.safeParse({ role: "user" });
    expect(result.success).toBe(true);
  });

  it("keeps visible fields required", () => {
    const roleField = z.string().register(formRegistry, {
      inputType: "select",
      labelKey: "role",
      options: [
        { value: "user", labelKey: "user" },
        { value: "admin", labelKey: "admin" },
      ],
    });
    const adminCodeField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "adminCode",
      condition: {
        dependsOn: "role",
        operator: "equals",
        value: "admin",
      },
    });

    const schema = z.object({
      role: roleField,
      adminCode: adminCodeField,
    });

    // When role is "admin", adminCode should be required
    const conditionalSchema = createConditionalSchema(schema, {
      role: "admin",
    });

    // Should fail without adminCode
    const result = conditionalSchema.safeParse({ role: "admin" });
    expect(result.success).toBe(false);

    // Should pass with adminCode
    const resultWithCode = conditionalSchema.safeParse({
      role: "admin",
      adminCode: "secret",
    });
    expect(resultWithCode.success).toBe(true);
  });
});
