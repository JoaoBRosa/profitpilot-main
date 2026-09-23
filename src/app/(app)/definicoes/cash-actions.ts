"use server";

import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Store } from "@/models/Store";
import { CashEntry } from "@/models/CashEntry";
import { parseDateInput } from "@/lib/period";
import { assertStoreAccess } from "@/lib/store-scope";
import { isManualCashType } from "@/lib/cash-entries";
import { parseLocaleNumber } from "@/lib/parse-number";

export type CashActionState = { ok?: boolean; error?: string };

const ROLES_EDIT = ["owner", "admin", "editor"];

const addSchema = z.object({
  storeId: z.string().trim().min(1),
  type: z.enum(["manual_in", "manual_out"]),
  amount: z.number().positive("Enter an amount greater than zero."),
  dueDateKey: z.string().trim().min(1),
  description: z.string().trim().min(2, "Describe the reason (min. 2 characters).").max(500),
  confirm: z.literal("yes", {
    message: "Confirm the movement before saving.",
  }),
});

export async function addCashEntryAction(
  _prev: CashActionState,
  formData: FormData,
): Promise<CashActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to record capital movements." };
  }

  const parsed = addSchema.safeParse({
    storeId: formData.get("storeId"),
    type: formData.get("type"),
    amount: parseLocaleNumber(formData.get("amount")),
    dueDateKey: String(formData.get("dueDateKey") ?? ""),
    description: String(formData.get("description") ?? "").trim(),
    confirm: formData.get("confirm") === "on" ? "yes" : undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid data." };
  }
  const d = parsed.data;

  const day = parseDateInput(d.dueDateKey);
  if (!day) return { error: "Invalid date." };

  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (day > today) {
    return { error: "You can’t record movements on future days." };
  }

  try {
    assertStoreAccess(user.storeAccess, d.storeId);
  } catch {
    return { error: "No access to this store." };
  }

  await connectToDatabase();
  const store = await Store.findOne({
    _id: d.storeId,
    workspaceId: user.workspaceId,
    deletedAt: null,
  })
    .select("currency")
    .lean();
  if (!store) return { error: "Store not found." };

  if (!isManualCashType(d.type)) {
    return { error: "Invalid movement type." };
  }

  await CashEntry.create({
    workspaceId: user.workspaceId,
    storeId: store._id,
    type: d.type,
    amount: d.amount,
    currency: store.currency ?? "EUR",
    dueDateKey: d.dueDateKey,
    description: d.description,
    createdBy: new mongoose.Types.ObjectId(user.id),
  });

  revalidatePath("/definicoes");
  revalidatePath("/tesouraria");
  revalidatePath("/financas");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteCashEntryAction(
  _prev: CashActionState,
  formData: FormData,
): Promise<CashActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const entryId = String(formData.get("entryId") ?? "");
  if (!mongoose.isValidObjectId(entryId)) {
    return { error: "Invalid record." };
  }

  await connectToDatabase();
  const entry = await CashEntry.findOne({
    _id: entryId,
    workspaceId: user.workspaceId,
    deletedAt: null,
    type: { $in: ["manual_in", "manual_out"] },
  }).lean();
  if (!entry) return { error: "Record not found." };

  try {
    assertStoreAccess(user.storeAccess, String(entry.storeId));
  } catch {
    return { error: "No access to this store." };
  }

  await CashEntry.updateOne(
    { _id: entry._id },
    { $set: { deletedAt: new Date() } },
  );

  revalidatePath("/definicoes");
  revalidatePath("/tesouraria");
  revalidatePath("/financas");
  return { ok: true };
}
