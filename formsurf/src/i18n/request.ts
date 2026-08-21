import { notFound } from "next/navigation";
import * as rootParams from "next/root-params";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import type { Messages } from "@/forms/types";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale }) => {
  if (!locale) {
    const paramValue = await rootParams.locale();
    if (hasLocale(routing.locales, paramValue)) {
      locale = paramValue;
    } else {
      notFound();
    }
  }

  const messagesModule = (await import(`../messages/${locale}.json`, {
    with: { type: "json" },
  })) as {
    default: Messages;
  };

  return {
    locale,
    messages: messagesModule.default,
  };
});
