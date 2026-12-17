"use client";

/**
 * FieldRenderer - Routes to the appropriate wrapped field component based on type.
 * Handles conditional visibility based on other field values.
 *
 * Performance: Only subscribes to the specific dependency field needed for
 * conditional visibility, not all form values. Non-conditional fields have
 * no useWatch subscription at all.
 */

import { memo } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { WrappedCheckbox } from "@/components/fields/wrapped-checkbox";
import { WrappedCheckboxGroup } from "@/components/fields/wrapped-checkbox-group";
import { WrappedRadio } from "@/components/fields/wrapped-radio";
import { WrappedSelect } from "@/components/fields/wrapped-select";
import { WrappedText } from "@/components/fields/wrapped-text";
import { evaluateCondition } from "@/lib/schemas/conditional";
import type { ResolvedFieldConfig } from "@/lib/schemas/types";

type FieldRendererProps = {
  config: ResolvedFieldConfig;
};

function FieldRendererInner({ config }: FieldRendererProps) {
  const { control } = useFormContext();

  // Only watch the specific dependency field, if any.
  // When disabled=true, useWatch returns undefined and creates no subscription.
  // Type assertion is safe: when dependsOn is undefined, disabled is true and name isn't used.
  const dependsOn = config.condition?.dependsOn;
  const dependencyValue: unknown = useWatch({
    control,
    name: dependsOn as string,
    disabled: !dependsOn,
  });

  // Check if field should be visible
  if (config.condition) {
    const conditionValues: Record<string, unknown> = {
      [config.condition.dependsOn]: dependencyValue,
    };
    const isVisible = evaluateCondition(config.condition, conditionValues);
    if (!isVisible) {
      return null;
    }
  }

  // Render appropriate wrapped field component based on type
  switch (config.inputType) {
    case "text":
    case "email":
    case "password":
    case "tel":
    case "url":
    case "number":
    case "textarea":
      return <WrappedText config={config} />;

    case "select":
      return <WrappedSelect config={config} />;

    case "checkbox":
      return <WrappedCheckbox config={config} />;

    case "radio":
      return <WrappedRadio config={config} />;

    case "checkbox-group":
      return <WrappedCheckboxGroup config={config} />;

    default: {
      // Exhaustive check - this should never be reached if all inputTypes are handled
      const _exhaustive: never = config;
      console.warn(
        `Unknown input type: ${(_exhaustive as ResolvedFieldConfig).inputType}`,
      );
      return null;
    }
  }
}

/**
 * Memoized FieldRenderer to prevent re-renders from parent component.
 * Combined with targeted useWatch, this ensures fields only re-render
 * when their specific dependencies change.
 */
export const FieldRenderer = memo(FieldRendererInner);
