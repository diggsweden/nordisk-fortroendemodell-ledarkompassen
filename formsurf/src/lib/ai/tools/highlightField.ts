/**
 * Highlight field tool definition.
 *
 * Allows the AI to draw user attention to specific form fields.
 */

import { tool } from "ai";
import { z } from "zod";

/**
 * Input schema for field highlighting.
 */
const highlightFieldSchema = z.object({
  fieldName: z.string().describe("Name of the field to highlight"),
  message: z.string().describe("Message to display with the highlight"),
});

/**
 * Tool for highlighting a form field.
 *
 * The AI uses this to draw user attention to specific fields.
 * Returns a structured response for client-side execution.
 */
export const highlightFieldTool = tool({
  description: "Highlight a field to draw user attention",
  inputSchema: highlightFieldSchema,
});
