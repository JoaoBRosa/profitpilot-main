"use server";

import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Store } from "@/models/Store";
import { Workspace } from "@/models/Workspace";
import { EXPENSE_FREQUENCIES } from "@/lib/expense-constants";
import { OTHER_INCOME_CATEGORIES } from "@/lib/other-income-constants";
import { OtherIncome } from "@/models/OtherIncome";
import { parseDateInput } from "@/lib/period";
import { assertStoreAccess } from "@/lib/store-scope";
import { parseLocaleNumber } from "@/lib/parse-number";
import { convertOtherIncomeToBase } from "@/lib/other-income";
import { isAdInputCurrency } from "@/lib/fx";

export type OtherIncomeActionState = { ok?: boolean; error?: string };

const ROLES_EDIT = ["owner", "admin", "editor"];

const otherIncomeSchema = z.object({
  name: z.string().trim().min(2, "Nome demasiado curto.").max(120),
  category: z.enum(OTHER_INCOME_CATEGORIES),
  amount: z.number().positive("Indica um valor maior que zero."),
  currency: z.string().trim().min(3).max(3),
  frequency: z.enum(EXPENSE_FREQUENCIES),
  startDateKey: z.string().trim().min(10),
  endDateKey: z.string().trim().optional(),
  storeId: z.string().trim().optional(),
});

type ParsedOtherIncome = z.infer<typeof otherIncomeSchema>;

function parseOtherIncomeFormData(formData: FormData): {
  data?: ParsedOtherIncome;
  error?: string;
} {
  const storeRaw = String(formData.get("storeId") ?? "").trim();
  const endRaw = String(formData.get("endDateKey") ?? "").trim();

  const parsed = otherIncomeSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    amount: parseLocaleNumber(formData.get("amount")),
    currency: String(formData.get("currency") ?? "EUR").toUpperCase(),
    frequency: formData.get("frequency"),
    startDateKey: String(formData.get("startDateKey") ?? ""),
    endDateKey: endRaw || undefined,
    storeId: storeRaw || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const d = parsed.data;
  if (!isAdInputCurrency(d.currency)) {
    return { error: "Moeda inválida (EUR, USD ou GBP)." };
  }
  if (!parseDateInput(d.startDateKey)) {
    return { error: "Data de início inválida." };
  }
  if (d.endDateKey && !parseDateInput(d.endDateKey)) {
    return { error: "Data de fim inválida." };
  }
  if (d.endDateKey && d.endDateKey < d.startDateKey) {
    return { error: "A data de fim não pode ser anterior ao início." };
  }

  return { data: d };
}

async function resolveIncomeStoreId(
  workspaceId: mongoose.Types.ObjectId | string,
  storeId: string | undefined,
  userStoreAccess: Parameters<typeof assertStoreAccess>[0],
): Promise<{ storeOid: mongoose.Types.ObjectId | null; error?: string }> {
  const wsOid =
    workspaceId instanceof mongoose.Types.ObjectId
      ? workspaceId
      : new mongoose.Types.ObjectId(workspaceId);
  if (!storeId) return { storeOid: null };
  try {
    assertStoreAccess(userStoreAccess, storeId);
  } catch {
    return { storeOid: null, error: "Sem acesso a esta loja." };
  }
  const store = await Store.findOne({
    _id: storeId,
    workspaceId: wsOid,
    deletedAt: null,
  })
    .select("_id")
    .lean();
  if (!store) return { storeOid: null, error: "Loja não encontrada." };
  return { storeOid: store._id };
}

export async function addOtherIncomeAction(
  _prev: OtherIncomeActionState,
  formData: FormData,
): Promise<OtherIncomeActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para registar receitas." };
  }

  const parsed = parseOtherIncomeFormData(formData);
  if (parsed.error || !parsed.data) {
    return { error: parsed.error ?? "Dados inválidos." };
  }
  const d = parsed.data;

  if (d.storeId) {
    try {
      assertStoreAccess(user.storeAccess, d.storeId);
    } catch {
      return { error: "Sem acesso a esta loja." };
    }
  }

  await connectToDatabase();
  const workspace = await Workspace.findById(user.workspaceId)
    .select("baseCurrency")
    .lean();
  const baseCurrency = workspace?.baseCurrency ?? "EUR";

  const storeRes = await resolveIncomeStoreId(
    user.workspaceId,
    d.storeId,
    user.storeAccess,
  );
  if (storeRes.error) return { error: storeRes.error };

  const { amountBase } = await convertOtherIncomeToBase(
    d.amount,
    d.currency,
    baseCurrency,
    d.startDateKey,
  );

  await OtherIncome.create({
    workspaceId: user.workspaceId,
    storeId: storeRes.storeOid,
    name: d.name,
    category: d.category,
    amount: d.amount,
    currency: d.currency,
    amountBase,
    frequency: d.frequency,
    recurring: d.frequency !== "one-time",
    startDateKey: d.startDateKey,
    endDateKey: d.endDateKey ?? null,
    createdBy: new mongoose.Types.ObjectId(user.id),
  });

  revalidatePath("/financas");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function updateOtherIncomeAction(
  _prev: OtherIncomeActionState,
  formData: FormData,
): Promise<OtherIncomeActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para editar receitas." };
  }

  const incomeId = String(formData.get("incomeId") ?? "");
  if (!mongoose.isValidObjectId(incomeId)) {
    return { error: "Registo inválido." };
  }

  const parsed = parseOtherIncomeFormData(formData);
  if (parsed.error || !parsed.data) {
    return { error: parsed.error ?? "Dados inválidos." };
  }
  const d = parsed.data;

  await connectToDatabase();
  const row = await OtherIncome.findOne({
    _id: incomeId,
    workspaceId: user.workspaceId,
    deletedAt: null,
  }).lean();
  if (!row) return { error: "Receita não encontrada." };

  if (row.storeId) {
    try {
      assertStoreAccess(user.storeAccess, String(row.storeId));
    } catch {
      return { error: "Sem acesso a esta loja." };
    }
  }

  if (d.storeId) {
    try {
      assertStoreAccess(user.storeAccess, d.storeId);
    } catch {
      return { error: "Sem acesso a esta loja." };
    }
  }

  const workspace = await Workspace.findById(user.workspaceId)
    .select("baseCurrency")
    .lean();
  const baseCurrency = workspace?.baseCurrency ?? "EUR";

  const storeRes = await resolveIncomeStoreId(
    user.workspaceId,
    d.storeId,
    user.storeAccess,
  );
  if (storeRes.error) return { error: storeRes.error };

  const { amountBase } = await convertOtherIncomeToBase(
    d.amount,
    d.currency,
    baseCurrency,
    d.startDateKey,
  );

  await OtherIncome.updateOne(
    { _id: row._id },
    {
      $set: {
        storeId: storeRes.storeOid,
        name: d.name,
        category: d.category,
        amount: d.amount,
        currency: d.currency,
        amountBase,
        frequency: d.frequency,
        recurring: d.frequency !== "one-time",
        startDateKey: d.startDateKey,
        endDateKey: d.endDateKey ?? null,
      },
    },
  );

  revalidatePath("/financas");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteOtherIncomeAction(
  _prev: OtherIncomeActionState,
  formData: FormData,
): Promise<OtherIncomeActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão." };
  }

  const incomeId = String(formData.get("incomeId") ?? "");
  if (!mongoose.isValidObjectId(incomeId)) {
    return { error: "Registo inválido." };
  }

  await connectToDatabase();
  const row = await OtherIncome.findOne({
    _id: incomeId,
    workspaceId: user.workspaceId,
    deletedAt: null,
  }).lean();
  if (!row) return { error: "Receita não encontrada." };

  if (row.storeId) {
    try {
      assertStoreAccess(user.storeAccess, String(row.storeId));
    } catch {
      return { error: "Sem acesso a esta loja." };
    }
  }

  await OtherIncome.updateOne(
    { _id: row._id },
    { $set: { deletedAt: new Date() } },
  );

  revalidatePath("/financas");
  revalidatePath("/dashboard");
  return { ok: true };
}
