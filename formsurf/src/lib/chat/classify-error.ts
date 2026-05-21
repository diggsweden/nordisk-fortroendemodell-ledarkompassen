/**
 * Maps a chat stream error to a localized i18n key.
 *
 * Returns the key relative to the "chat" next-intl namespace
 * (e.g. "errors.contextOverflow"), to be passed directly to
 * useTranslations("chat") in the widget.
 */
export function classifyChatError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = message.toLowerCase();
  if (lower.includes("context length") || lower.includes("too large")) {
    return "errors.contextOverflow";
  }
  return "errors.streamFailed";
}
