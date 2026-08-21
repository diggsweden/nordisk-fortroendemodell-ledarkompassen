import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  getResolvedFieldConfig,
  prepareFieldConfigs,
  prepareWizardPages,
} from "./form-utils";
import { formRegistry, type ResolvedFieldConfig } from "./schemas/types";

// Every registered form is a wizard now, so the sections-less branch of
// prepareWizardPages needs a synthetic fixture: "sectionless-fixture"
// resolves to the HCG form with its sections stripped. All real ids pass
// through untouched.
vi.mock("@/forms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/forms")>();
  return {
    ...actual,
    getFormById: (formId: string, locale?: string) => {
      if (formId === "sectionless-fixture") {
        const base = actual.getFormById("hcg-self-assessment", locale);
        return base ? { ...base, sections: undefined } : undefined;
      }
      return actual.getFormById(formId, locale);
    },
  };
});

// We need to test internal functions, so we'll create similar implementations
// for testing since they're not exported

function isOptionalField(field: z.ZodType): boolean {
  if (field instanceof z.ZodOptional) return true;
  if (field instanceof z.ZodNullable) return true;
  if (field instanceof z.ZodDefault) return true;
  const def = (field as { _def?: { optional?: boolean } })._def;
  if (def?.optional) return true;
  return false;
}

/**
 * Extract HTML5 validation constraints from a Zod string schema.
 * In Zod v4, minLength and maxLength are direct properties on the schema instance.
 */
function extractStringConstraints(field: z.ZodType): {
  minLength?: number;
  maxLength?: number;
} {
  // Unwrap optional/default wrappers to get the inner type
  let innerField: z.ZodType = field;
  if (field instanceof z.ZodOptional || field instanceof z.ZodDefault) {
    const def = field as unknown as { _def: { innerType: z.ZodType } };
    innerField = def._def.innerType;
  }

  // In Zod v4, minLength and maxLength are direct properties on string schemas
  const stringSchema = innerField as unknown as {
    minLength?: number | null;
    maxLength?: number | null;
  };

  const result: { minLength?: number; maxLength?: number } = {};

  if (typeof stringSchema.minLength === "number") {
    result.minLength = stringSchema.minLength;
  }
  if (typeof stringSchema.maxLength === "number") {
    result.maxLength = stringSchema.maxLength;
  }

  return result;
}

function buildFieldConfigs(
  schema: z.ZodObject<z.ZodRawShape>,
  t: (key: string) => string,
): ResolvedFieldConfig[] {
  const configs: ResolvedFieldConfig[] = [];

  for (const [name, field] of Object.entries(schema.shape)) {
    const meta = formRegistry.get(field as z.ZodType);
    if (!meta) continue;

    const baseConfig = {
      id: name,
      label: t(meta.labelKey),
      required: !isOptionalField(field as z.ZodType),
      aiHint: meta.aiHint,
      description: meta.descriptionKey ? t(meta.descriptionKey) : undefined,
      placeholder: meta.placeholderKey ? t(meta.placeholderKey) : undefined,
      condition: meta.condition,
      dependencies: meta.dependencies,
      gridColumn: meta.gridColumn,
      section: meta.sectionKey ? t(meta.sectionKey) : undefined,
    };

    let config: ResolvedFieldConfig;

    if (meta.inputType === "select") {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        options: meta.options.map((opt) => ({
          value: opt.value,
          label: t(opt.labelKey),
          exclusive: opt.exclusive,
        })),
      };
    } else if (
      meta.inputType === "radio" ||
      meta.inputType === "checkbox-group"
    ) {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        options: meta.options.map((opt) => ({
          value: opt.value,
          label: t(opt.labelKey),
          exclusive: opt.exclusive,
        })),
        optionsColumns: meta.optionsColumns,
      };
    } else if (meta.inputType === "checkbox") {
      config = {
        ...baseConfig,
        inputType: meta.inputType,
      };
    } else {
      const constraints = extractStringConstraints(field as z.ZodType);
      config = {
        ...baseConfig,
        inputType: meta.inputType,
        ...constraints,
      };
    }

    configs.push(config);
  }

  return configs;
}

describe("isOptionalField", () => {
  it("returns true for ZodOptional", () => {
    const field = z.string().optional();
    expect(isOptionalField(field)).toBe(true);
  });

  it("returns true for ZodNullable", () => {
    const field = z.string().nullable();
    expect(isOptionalField(field)).toBe(true);
  });

  it("returns true for ZodDefault", () => {
    const field = z.string().default("default");
    expect(isOptionalField(field)).toBe(true);
  });

  it("returns true for field with _def.optional", () => {
    // Create a mock field-like object that has _def.optional set
    const mockField = {
      _def: { optional: true },
    } as unknown as z.ZodType;
    expect(isOptionalField(mockField)).toBe(true);
  });

  it("returns false for required string", () => {
    const field = z.string();
    expect(isOptionalField(field)).toBe(false);
  });

  it("returns false for required number", () => {
    const field = z.number();
    expect(isOptionalField(field)).toBe(false);
  });
});

describe("extractStringConstraints", () => {
  it("extracts min constraint from z.string().min()", () => {
    const field = z.string().min(3);
    const constraints = extractStringConstraints(field);
    expect(constraints.minLength).toBe(3);
  });

  it("extracts max constraint from z.string().max()", () => {
    const field = z.string().max(100);
    const constraints = extractStringConstraints(field);
    expect(constraints.maxLength).toBe(100);
  });

  it("extracts both min and max constraints", () => {
    const field = z.string().min(2).max(50);
    const constraints = extractStringConstraints(field);
    expect(constraints.minLength).toBe(2);
    expect(constraints.maxLength).toBe(50);
  });

  it("unwraps optional wrapper", () => {
    const field = z.string().min(5).optional();
    const constraints = extractStringConstraints(field);
    expect(constraints.minLength).toBe(5);
  });

  it("unwraps default wrapper", () => {
    const field = z.string().max(20).default("test");
    const constraints = extractStringConstraints(field);
    expect(constraints.maxLength).toBe(20);
  });

  it("returns empty object for non-string types", () => {
    const field = z.number();
    const constraints = extractStringConstraints(field);
    expect(constraints).toEqual({});
  });

  it("returns empty object for string without constraints", () => {
    const field = z.string();
    const constraints = extractStringConstraints(field);
    expect(constraints).toEqual({});
  });
});

describe("buildFieldConfigs", () => {
  const mockTranslator = (key: string) => `translated:${key}`;

  it("builds config for text input", () => {
    const nameField = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "form.name.label",
      placeholderKey: "form.name.placeholder",
    });

    const schema = z.object({ name: nameField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({
      id: "name",
      inputType: "text",
      label: "translated:form.name.label",
      placeholder: "translated:form.name.placeholder",
      required: true,
    });
  });

  it("builds config for select input with options", () => {
    const roleField = z.string().register(formRegistry, {
      inputType: "select",
      labelKey: "form.role.label",
      options: [
        { value: "admin", labelKey: "form.role.admin" },
        { value: "user", labelKey: "form.role.user" },
      ],
    });

    const schema = z.object({ role: roleField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0]).toMatchObject({
      id: "role",
      inputType: "select",
      options: [
        { value: "admin", label: "translated:form.role.admin" },
        { value: "user", label: "translated:form.role.user" },
      ],
    });
  });

  it("builds config for radio input with optionsColumns", () => {
    const preferenceField = z.string().register(formRegistry, {
      inputType: "radio",
      labelKey: "form.preference.label",
      options: [
        { value: "yes", labelKey: "form.yes" },
        { value: "no", labelKey: "form.no" },
      ],
      optionsColumns: 2,
    });

    const schema = z.object({ preference: preferenceField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0]).toMatchObject({
      inputType: "radio",
      optionsColumns: 2,
    });
  });

  it("builds config for checkbox-group input", () => {
    const tagsField = z.array(z.string()).register(formRegistry, {
      inputType: "checkbox-group",
      labelKey: "form.tags.label",
      options: [
        { value: "a", labelKey: "form.tags.a" },
        { value: "b", labelKey: "form.tags.b" },
      ],
      optionsColumns: 3,
    });

    const schema = z.object({ tags: tagsField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0]).toMatchObject({
      inputType: "checkbox-group",
      optionsColumns: 3,
      options: [
        { value: "a", label: "translated:form.tags.a" },
        { value: "b", label: "translated:form.tags.b" },
      ],
    });
  });

  it("builds config for checkbox input", () => {
    const agreeField = z.boolean().register(formRegistry, {
      inputType: "checkbox",
      labelKey: "form.agree.label",
    });

    const schema = z.object({ agree: agreeField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0]).toMatchObject({
      id: "agree",
      inputType: "checkbox",
    });
  });

  it("extracts string constraints for text inputs", () => {
    const passwordField = z.string().min(8).max(100).register(formRegistry, {
      inputType: "password",
      labelKey: "form.password.label",
    });

    const schema = z.object({ password: passwordField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0]).toMatchObject({
      inputType: "password",
      minLength: 8,
      maxLength: 100,
    });
  });

  it("sets required false for optional fields", () => {
    const nicknameField = z.string().optional().register(formRegistry, {
      inputType: "text",
      labelKey: "form.nickname.label",
    });

    const schema = z.object({ nickname: nicknameField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0].required).toBe(false);
  });

  it("includes aiHint when provided", () => {
    const emailField = z.string().register(formRegistry, {
      inputType: "email",
      labelKey: "form.email.label",
      aiHint: "Work email preferred",
    });

    const schema = z.object({ email: emailField });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0].aiHint).toBe("Work email preferred");
  });

  it("translates section key", () => {
    const fieldWithSection = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "form.field.label",
      sectionKey: "form.section.personal",
    });

    const schema = z.object({ field: fieldWithSection });
    const configs = buildFieldConfigs(schema, mockTranslator);

    expect(configs[0].section).toBe("translated:form.section.personal");
  });

  it("skips fields without metadata", () => {
    const fieldWithMeta = z.string().register(formRegistry, {
      inputType: "text",
      labelKey: "form.with.label",
    });
    const fieldWithoutMeta = z.string(); // Not registered

    const schema = z.object({
      withMeta: fieldWithMeta,
      withoutMeta: fieldWithoutMeta,
    });

    const configs = buildFieldConfigs(schema, mockTranslator);

    // Only field with registered metadata should be in configs
    expect(configs).toHaveLength(1);
    expect(configs[0].id).toBe("withMeta");
  });
});

describe("getResolvedFieldConfig", () => {
  const mockConfigs: ResolvedFieldConfig[] = [
    {
      id: "name",
      inputType: "text",
      label: "Name",
      required: true,
    },
    {
      id: "email",
      inputType: "email",
      label: "Email",
      required: true,
    },
    {
      id: "role",
      inputType: "select",
      label: "Role",
      required: false,
      options: [{ value: "user", label: "User" }],
    },
  ];

  it("finds config by id", () => {
    const config = getResolvedFieldConfig(mockConfigs, "email");
    expect(config).toEqual({
      id: "email",
      inputType: "email",
      label: "Email",
      required: true,
    });
  });

  it("returns undefined for non-existent id", () => {
    const config = getResolvedFieldConfig(mockConfigs, "phone");
    expect(config).toBeUndefined();
  });

  it("returns first match when multiple configs exist", () => {
    const config = getResolvedFieldConfig(mockConfigs, "name");
    expect(config?.id).toBe("name");
  });

  it("handles empty configs array", () => {
    const config = getResolvedFieldConfig([], "name");
    expect(config).toBeUndefined();
  });
});

describe("sectionKey passthrough", () => {
  it("exposes raw sectionKey on resolved field configs", async () => {
    const configs = await prepareFieldConfigs("hcg-self-assessment", "en");
    const q1 = configs.find((c) => c.id === "q1-budget-for-involvement");
    expect(q1?.sectionKey).toBe("sections.prompt-1");
  });
});

describe("prepareWizardPages", () => {
  it("returns null for forms without sections", async () => {
    expect(await prepareWizardPages("sectionless-fixture", "en")).toBeNull();
  });

  it("builds pages for ai-risk-assessment (6 numbered steps)", async () => {
    const pages = await prepareWizardPages("ai-risk-assessment", "en");
    expect(pages).not.toBeNull();
    expect(pages).toHaveLength(6);
    // No intro step — every page is numbered 1..6
    expect(pages?.[0].numberedIndex).toBe(1);
    expect(pages?.[5].numberedIndex).toBe(6);
    expect(pages?.[0].numberedTotal).toBe(6);
    // Field distribution follows the schema's contiguous section runs
    expect(pages?.map((p) => p.fieldIds.length)).toEqual([5, 8, 2, 8, 7, 6]);
    // Every schema field lands on exactly one page
    const allIds = pages?.flatMap((p) => p.fieldIds) ?? [];
    expect(allIds).toHaveLength(36);
    expect(new Set(allIds).size).toBe(36);
  });

  it("throws for unknown form ids", async () => {
    await expect(prepareWizardPages("nope", "en")).rejects.toThrow(/not found/);
  });

  it("builds pages for hcg-self-assessment (context + 8 principles)", async () => {
    const pages = await prepareWizardPages("hcg-self-assessment", "en");
    expect(pages).not.toBeNull();
    expect(pages).toHaveLength(9);
    expect(pages?.[0].numberedIndex).toBeNull();
    expect(pages?.[1].numberedIndex).toBe(1);
    expect(pages?.[8].numberedIndex).toBe(8);
    expect(pages?.[8].numberedTotal).toBe(8);
    // Every schema field lands on exactly one page
    const allIds = pages?.flatMap((p) => p.fieldIds) ?? [];
    expect(allIds).toHaveLength(25);
    expect(new Set(allIds).size).toBe(25);
  });
});
