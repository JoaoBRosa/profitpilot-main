"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import {
  createTestCollectionAction,
  deleteTestCollectionAction,
  updateTestCollectionAction,
} from "@/app/(app)/operacao/actions";

export type TestedCollectionState = {
  ok?: boolean;
  error?: string;
  nonce?: number;
};

function nameFromCollectionUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return decodeURIComponent(last).replace(/[-_]+/g, " ");
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 80);
  }
}

export async function saveTestedCollectionAction(
  _prev: TestedCollectionState,
  formData: FormData,
): Promise<TestedCollectionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "").trim();
  const storeId = String(formData.get("storeId") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const testDate = String(formData.get("testDate") ?? "").trim();
  const outcome = String(formData.get("outcome") ?? "testing").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  if (!storeId) return { error: "Pick a store." };
  if (!id && !url) return { error: "Paste the collection link." };
  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { error: "The link must start with http:// or https://." };
      }
    } catch {
      return { error: "Invalid link." };
    }
  }

  const name = url ? nameFromCollectionUrl(url) : undefined;
  const status =
    outcome === "winner" ||
    outcome === "failed" ||
    outcome === "skipped" ||
    outcome === "queue"
      ? outcome
      : "testing";

  if (id) {
    const result = await updateTestCollectionAction({
      id,
      ...(url ? { url, name } : {}),
      status,
      notes,
      scheduledStartDate: testDate || null,
    });
    return result.error ? { error: result.error } : { ok: true, nonce: Date.now() };
  }

  if (!name) return { error: "Paste the collection link." };

  const result = await createTestCollectionAction({
    storeId,
    name,
    url,
    status,
    notes,
    scheduledStartDate: testDate || undefined,
  });
  if (result.error?.includes("Already exists") && name) {
    const dated = await createTestCollectionAction({
      storeId,
      name: `${name} (${testDate || new Date().toISOString().slice(0, 10)})`,
      url,
      status,
      notes,
      scheduledStartDate: testDate || undefined,
    });
    return dated.error ? { error: dated.error } : { ok: true, nonce: Date.now() };
  }
  return result.error ? { error: result.error } : { ok: true, nonce: Date.now() };
}

export async function removeTestedCollectionAction(
  _prev: TestedCollectionState,
  formData: FormData,
): Promise<TestedCollectionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { error: "Invalid record." };
  const result = await deleteTestCollectionAction(id);
  revalidatePath("/anuncios");
  return result.error ? { error: result.error } : { ok: true, nonce: Date.now() };
}
