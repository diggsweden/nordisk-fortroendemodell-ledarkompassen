import { devToolsMiddleware } from "@ai-sdk/devtools";
import { type LanguageModel, wrapLanguageModel } from "ai";

export function wrapModelWithDevTools(
  model: Extract<LanguageModel, { specificationVersion: "v3" }>,
) {
  return wrapLanguageModel({
    model,
    middleware: devToolsMiddleware(),
  });
}
