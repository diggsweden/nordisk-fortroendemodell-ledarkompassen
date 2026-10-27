"use server";

import { redirect } from "next/navigation";
import {
  createAuthToken,
  getSafeRedirectUrl,
  setAuthCookie,
  verifyPassword,
} from "@/lib/auth";

export type LoginState = {
  error: boolean;
};

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  // Gate disabled: nothing to log in to, so don't touch the input at all.
  if (!process.env.AUTH_PASSWORD) {
    return { error: true };
  }

  const password = formData.get("password");
  const redirectTo = formData.get("redirect");

  if (typeof password !== "string" || !password) {
    return { error: true };
  }

  if (!verifyPassword(password)) {
    return { error: true };
  }

  const token = await createAuthToken();
  await setAuthCookie(token);

  const safeUrl = getSafeRedirectUrl(
    typeof redirectTo === "string" ? redirectTo : undefined,
  );

  redirect(safeUrl);
}
