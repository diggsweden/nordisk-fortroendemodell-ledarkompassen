/**
 * Navigate form tool definition.
 *
 * Allows the AI to navigate multi-step forms programmatically.
 */

import { z } from 'zod';
import { tool } from 'ai';

/**
 * Input schema for form navigation.
 */
const navigateFormSchema = z.object({
  step: z.number().describe('Step number to navigate to'),
  direction: z
    .enum(['next', 'previous', 'goto'])
    .optional()
    .describe('Navigation direction'),
});

/**
 * Tool for navigating multi-step forms.
 *
 * Allows the AI to programmatically move between form steps.
 * Returns a structured response for client-side execution.
 */
export const navigateFormTool = tool({
  description: 'Navigate to a specific step in a multi-step form',
  inputSchema: navigateFormSchema,
  execute: (input) => ({
    action: 'navigate' as const,
    step: input.step,
    direction: input.direction ?? 'goto',
  }),
});
