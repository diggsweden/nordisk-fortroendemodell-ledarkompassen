"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type LoginState, loginAction } from "./actions";

type LoginFormProps = {
  redirectTo: string;
};

export function LoginForm({ redirectTo }: LoginFormProps) {
  const t = useTranslations("loginPage");
  const [state, action, isPending] = useActionState<LoginState, FormData>(
    loginAction,
    { error: false },
  );

  return (
    <form action={action} className="flex w-full max-w-sm flex-col gap-6">
      <input type="hidden" name="redirect" value={redirectTo} />

      <div className="flex flex-col gap-2">
        <label
          htmlFor="password"
          className="text-sm font-medium text-brown-700"
        >
          {t("passwordLabel")}
        </label>
        <Input
          id="password"
          type="password"
          name="password"
          placeholder={t("passwordPlaceholder")}
          required
          autoFocus
          autoComplete="current-password"
          aria-invalid={state.error || undefined}
          aria-describedby={state.error ? "login-error" : undefined}
        />
        {state.error && (
          <p id="login-error" role="alert" className="text-sm text-destructive">
            {t("error")}
          </p>
        )}
      </div>

      <Button type="submit" disabled={isPending}>
        {t("submit")}
      </Button>
    </form>
  );
}
