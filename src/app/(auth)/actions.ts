"use server";

import { redirect } from "next/navigation";
import { loginUser, registerUser } from "@/lib/auth";
import {
  parseRegistrationContact,
  validateLoginIdentifier,
} from "@/lib/username";

export type AuthState = { error?: string };

function safeRedirectPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return "/dashboard";
  }
  return next;
}

export async function loginAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeRedirectPath(String(formData.get("next") ?? ""));

  const idError = validateLoginIdentifier(identifier);
  if (idError) return { error: idError };
  if (!password) {
    return { error: "Enter the password." };
  }

  try {
    await loginUser({ identifier, password });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn’t sign in." };
  }

  redirect(next);
}

export async function registerAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const name = String(formData.get("name") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const workspaceName = String(formData.get("workspaceName") ?? "").trim();

  if (!name) {
    return { error: "Enter the name." };
  }
  if (!password) {
    return { error: "Enter the password." };
  }
  const { validatePasswordStrength } = await import("@/lib/password-policy");
  const pwdErr = validatePasswordStrength(password);
  if (pwdErr) return { error: pwdErr };

  const contact = parseRegistrationContact(username, email);
  if (!contact.ok) {
    return { error: contact.error };
  }

  try {
    await registerUser({
      name,
      username: contact.contact.username,
      email: contact.contact.email,
      password,
      workspaceName,
    });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Couldn’t create the account.",
    };
  }

  redirect("/dashboard");
}
