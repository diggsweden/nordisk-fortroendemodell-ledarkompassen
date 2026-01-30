/**
 * Conditional field visibility utilities.
 */

import { z } from "zod";

import {
  type ConditionOperator,
  type FieldCondition,
  formRegistry,
} from "./types";

export function evaluateCondition(
  condition: FieldCondition,
  formValues: Record<string, unknown>,
): boolean {
  const dependentValue = formValues[condition.dependsOn];
  return evaluateOperator(condition.operator, dependentValue, condition.value);
}

function evaluateOperator(
  operator: ConditionOperator,
  fieldValue: unknown,
  conditionValue: unknown,
): boolean {
  switch (operator) {
    case "equals":
      return fieldValue === conditionValue;
    case "notEquals":
      return fieldValue !== conditionValue;
    case "contains":
      if (
        typeof fieldValue === "string" &&
        typeof conditionValue === "string"
      ) {
        return fieldValue.includes(conditionValue);
      }
      if (Array.isArray(fieldValue)) {
        return fieldValue.includes(conditionValue);
      }
      return false;
    case "isEmpty":
      return isEmpty(fieldValue);
    case "isNotEmpty":
      return !isEmpty(fieldValue);
    default:
      return true;
  }
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

export function getVisibleFields(
  schema: z.ZodObject<z.ZodRawShape>,
  formValues: Record<string, unknown>,
): string[] {
  const visible: string[] = [];

  for (const [name, field] of Object.entries(schema.shape)) {
    const meta = formRegistry.get(field as z.ZodType);
    const condition = meta?.condition;

    if (!condition || evaluateCondition(condition, formValues)) {
      visible.push(name);
    }
  }

  return visible;
}

export function isFieldVisible(
  field: z.ZodType,
  formValues: Record<string, unknown>,
): boolean {
  const meta = formRegistry.get(field);
  const condition = meta?.condition;
  return !condition || evaluateCondition(condition, formValues);
}

export function getDependentFields(
  schema: z.ZodObject<z.ZodRawShape>,
  fieldName: string,
): string[] {
  const dependents: string[] = [];

  for (const [name, field] of Object.entries(schema.shape)) {
    if (name === fieldName) continue;

    const meta = formRegistry.get(field as z.ZodType);
    const condition = meta?.condition;
    const deps = meta?.dependencies;

    if (condition?.dependsOn === fieldName && !dependents.includes(name)) {
      dependents.push(name);
    }
    if (deps?.includes(fieldName) && !dependents.includes(name)) {
      dependents.push(name);
    }
  }

  return dependents;
}

export function createConditionalSchema<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  formValues: Record<string, unknown>,
): z.ZodObject<z.ZodRawShape> {
  const visible = new Set(getVisibleFields(schema, formValues));

  const newShape = Object.fromEntries(
    Object.entries(schema.shape).map(([name, field]) => [
      name,
      visible.has(name) ? field : (field as z.ZodType).optional(),
    ]),
  ) as z.ZodRawShape;

  return z.object(newShape);
}
