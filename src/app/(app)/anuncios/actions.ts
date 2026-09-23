"use server";

import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { invalidateWorkspaceMetricsCache } from "@/lib/metrics-summary-cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Workspace } from "@/models/Workspace";
import { ManualAdSpend } from "@/models/ManualAdSpend";
import { parseDateInput } from "@/lib/period";
import { resolveAdSpendRange } from "@/lib/ad-spend";
import { AD_INPUT_CURRENCIES, isAdInputCurrency } from "@/lib/ad-currencies";
import { findStoreForUser } from "@/lib/store-scope";
import { parsePlatformInputs } from "@/lib/ad-spend-platforms";
import { buildAdSpendDayFromLines, buildZeroAdSpendDay } from "@/lib/ad-spend-save";
import { parseLocaleNumber } from "@/lib/parse-number";
import { purgeWorkspaceAdSpend } from "@/lib/ad-spend-purge";
import { importUsdAdSpendSheetForStore } from "@/lib/import-usd-ad-spend-sheet";

export type AdSpendState = {
  ok?: boolean;
  error?: string;
  /** Outro utilizador guardou primeiro — o cliente deve refrescar os dados. */
  conflict?: boolean;
  deleted?: number;
};

const ROLES_EDIT = ["owner", "admin", "editor"];

const schema = z.object({
  storeId: z.string().trim().min(1),
  date: z.string().trim().min(1),
  inputCurrency: z.enum(AD_INPUT_CURRENCIES),
  note: z.string().trim().max(500).optional(),
  /** ISO updatedAt visto pelo cliente — evita sobrescrever gravação mais recente. */
  ifMatchUpdatedAt: z.string().trim().optional(),
});

async function getBaseCurrency(workspaceId: string): Promise<string> {
  const ws = await Workspace.findById(workspaceId).select("baseCurrency").lean();
  return ws?.baseCurrency ?? "EUR";
}

function isDuplicateKeyError(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code: number }).code === 11000
  );
}

export async function saveManualAdSpendAction(
  _prev: AdSpendState,
  formData: FormData,
): Promise<AdSpendState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para editar ad spend." };
  }

  const rawCurrency = String(formData.get("inputCurrency") ?? "USD").toUpperCase();
  const inputCurrency = isAdInputCurrency(rawCurrency) ? rawCurrency : "USD";

  const parsed = schema.safeParse({
    storeId: formData.get("storeId"),
    date: formData.get("date"),
    inputCurrency,
    note: String(formData.get("note") ?? "").trim() || undefined,
    ifMatchUpdatedAt: String(formData.get("ifMatchUpdatedAt") ?? "").trim() || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { storeId, date, note, ifMatchUpdatedAt } = parsed.data;
  const explicitZero = formData.get("explicitZero") === "1";
  const platformLines = parsePlatformInputs(formData);

  if (!explicitZero && platformLines.length === 0) {
    return {
      error:
        "Indica o gasto em ads ou marca «Sem gasto (0€)» se não houve ads nesse dia.",
    };
  }

  const day = parseDateInput(date);
  if (!day) return { error: "Data inválida." };

  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (day > today) {
    return { error: "Não podes registar ad spend para dias futuros." };
  }

  await connectToDatabase();
  const store = await findStoreForUser(
    user,
    storeId,
    "importStartDate createdAt ianaTimezone",
  );
  if (!store) return { error: "Loja não encontrada ou sem acesso." };

  const { fromKey } = resolveAdSpendRange(
    store.importStartDate,
    store.createdAt,
  );
  if (date < fromKey) {
    return {
      error: `Só podes registar ad spend a partir de ${fromKey} (data de importação da loja).`,
    };
  }

  const baseCurrency = await getBaseCurrency(user.workspaceId);

  let built;
  try {
    if (explicitZero) {
      built = buildZeroAdSpendDay(parsed.data.inputCurrency, baseCurrency);
    } else {
      built = await buildAdSpendDayFromLines(
        platformLines,
        parsed.data.inputCurrency,
        baseCurrency,
        date,
      );
    }
  } catch (e) {
    return {
      error:
        e instanceof Error ? e.message : "Falha na conversão de moeda.",
    };
  }

  const payload = {
    workspaceId: user.workspaceId,
    storeId: store._id,
    dateKey: date,
    amount: built.amount,
    currency: baseCurrency,
    inputAmount: built.inputAmount,
    inputCurrency: built.inputCurrency,
    fxRate: built.fxRate,
    extraFee: built.extraFee,
    inputExtraFee: built.inputExtraFee,
    lines: built.lines,
    note: note ?? "",
    source: "manual" as const,
    updatedBy: new mongoose.Types.ObjectId(user.id),
  };

  const existing = await ManualAdSpend.findOne({
    storeId: store._id,
    dateKey: date,
  })
    .select("updatedAt")
    .lean();

  if (existing) {
    if (!ifMatchUpdatedAt) {
      return {
        conflict: true,
        error:
          "Este dia já foi guardado por outro utilizador. Actualizámos a lista — confirma o valor antes de voltar a guardar.",
      };
    }
    const clientTs = new Date(ifMatchUpdatedAt).getTime();
    const serverTs = existing.updatedAt
      ? new Date(existing.updatedAt).getTime()
      : 0;
    if (Number.isNaN(clientTs) || clientTs !== serverTs) {
      return {
        conflict: true,
        error:
          "Alguém guardou antes de ti. Os dados foram actualizados — confirma o valor e volta a guardar se necessário.",
      };
    }

    const updated = await ManualAdSpend.findOneAndUpdate(
      {
        storeId: store._id,
        dateKey: date,
        updatedAt: existing.updatedAt,
      },
      { $set: payload },
      { new: true },
    );
    if (!updated) {
      return {
        conflict: true,
        error:
          "Alguém guardou antes de ti. Os dados foram actualizados — confirma o valor e volta a guardar se necessário.",
      };
    }
  } else {
    try {
      await ManualAdSpend.create(payload);
    } catch (e) {
      if (isDuplicateKeyError(e)) {
        return {
          conflict: true,
          error:
            "Alguém guardou antes de ti. Os dados foram actualizados — confirma o valor e volta a guardar se necessário.",
        };
      }
      throw e;
    }
  }

  revalidatePath("/anuncios");
  revalidatePath("/dashboard");
  revalidatePath("/financas");
  revalidatePath("/decisao");
  invalidateWorkspaceMetricsCache(user.workspaceId);
  return { ok: true };
}

export async function deleteManualAdSpendAction(
  _prev: AdSpendState,
  formData: FormData,
): Promise<AdSpendState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para editar ad spend." };
  }

  const storeId = String(formData.get("storeId") ?? "");
  const date = String(formData.get("date") ?? "");
  if (!storeId || !date) return { error: "Dados inválidos." };

  const ifMatchUpdatedAt = String(formData.get("ifMatchUpdatedAt") ?? "").trim();

  await connectToDatabase();
  const store = await findStoreForUser(
    user,
    storeId,
    "importStartDate createdAt",
  );
  if (!store) return { error: "Loja não encontrada ou sem acesso." };

  const filter: Record<string, unknown> = {
    storeId: store._id,
    dateKey: date,
  };
  if (ifMatchUpdatedAt) {
    filter.updatedAt = new Date(ifMatchUpdatedAt);
  }

  const deleted = await ManualAdSpend.deleteOne(filter);
  if (deleted.deletedCount === 0 && ifMatchUpdatedAt) {
    return {
      conflict: true,
      error:
        "O registo mudou entretanto. Actualizámos a lista — tenta novamente se ainda quiseres apagar.",
    };
  }

  revalidatePath("/anuncios");
  revalidatePath("/dashboard");
  revalidatePath("/financas");
  invalidateWorkspaceMetricsCache(user.workspaceId);
  return { ok: true };
}

/** Spend + CTR da folha diária (P&L / performance) — ad spend introduzido em USD. */
export async function saveDailySheetRowAction(
  _prev: AdSpendState,
  formData: FormData,
): Promise<AdSpendState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para editar ad spend." };
  }

  const storeId = String(formData.get("storeId") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  if (!storeId || !parseDateInput(date)) {
    return { error: "Loja ou data inválida." };
  }

  const spendRaw = String(formData.get("adSpend") ?? "").trim();
  const ctrRaw = String(formData.get("ctr") ?? "").trim();
  const hasSpend = spendRaw.length > 0;
  const hasCtr = ctrRaw.length > 0;
  if (!hasSpend && !hasCtr && formData.get("clearCtr") !== "1") {
    return { error: "Indica o ad spend ou o CTR." };
  }

  let amount: number | null = null;
  if (hasSpend) {
    amount = parseLocaleNumber(spendRaw);
    if (amount == null || amount < 0) {
      return { error: "Ad spend inválido." };
    }
  }

  let ctr: number | null | undefined;
  if (formData.get("clearCtr") === "1" && !hasCtr) {
    ctr = null;
  } else if (hasCtr) {
    const n = parseLocaleNumber(ctrRaw);
    if (n == null || n < 0 || n > 100) {
      return { error: "CTR inválido (0–100)." };
    }
    ctr = n;
  }

  await connectToDatabase();
  const store = await findStoreForUser(
    user,
    storeId,
    "importStartDate createdAt",
  );
  if (!store) return { error: "Loja não encontrada ou sem acesso." };

  const { fromKey } = resolveAdSpendRange(
    store.importStartDate,
    store.createdAt,
  );
  if (date < fromKey) {
    return {
      error: `Só podes registar ad spend a partir de ${fromKey}.`,
    };
  }

  const baseCurrency = await getBaseCurrency(user.workspaceId);
  const existing = await ManualAdSpend.findOne({
    storeId: store._id,
    dateKey: date,
  }).lean();

  const $set: Record<string, unknown> = {
    workspaceId: user.workspaceId,
    storeId: store._id,
    dateKey: date,
    currency: baseCurrency,
    source: "manual",
    updatedBy: new mongoose.Types.ObjectId(user.id),
  };

  if (amount != null) {
    try {
      const built =
        amount === 0
          ? buildZeroAdSpendDay("USD", baseCurrency)
          : await buildAdSpendDayFromLines(
              [
                {
                  platform: "google",
                  spend: amount,
                  extraFeeFixed: 0,
                  agencyFeePercent: 0,
                  inputCurrency: "USD",
                },
              ],
              "USD",
              baseCurrency,
              date,
            );
      $set.amount = built.amount;
      $set.inputAmount = built.inputAmount ?? amount;
      $set.inputCurrency = "USD";
      $set.fxRate = built.fxRate;
      $set.extraFee = built.extraFee;
      $set.inputExtraFee = built.inputExtraFee ?? 0;
      $set.lines = built.lines;
    } catch (e) {
      return {
        error:
          e instanceof Error ? e.message : "Falha na conversão USD → moeda da loja.",
      };
    }
  } else if (!existing) {
    $set.amount = 0;
    $set.inputAmount = 0;
    $set.inputCurrency = "USD";
    $set.fxRate = 1;
    $set.extraFee = 0;
    $set.lines = [];
  }

  if (ctr !== undefined) $set.ctr = ctr;

  await ManualAdSpend.findOneAndUpdate(
    { storeId: store._id, dateKey: date },
    { $set },
    { upsert: true, new: true },
  );

  revalidatePath("/anuncios");
  revalidatePath("/dashboard");
  revalidatePath("/financas");
  revalidatePath("/metricas");
  invalidateWorkspaceMetricsCache(user.workspaceId);
  return { ok: true };
}

export async function importUsdAdSpendSheetAction(
  _prev: AdSpendState,
  formData: FormData,
): Promise<AdSpendState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "Sem permissão para importar ad spend." };
  }

  const storeId = String(formData.get("storeId") ?? "").trim();
  if (!storeId) return { error: "Loja em falta." };

  await connectToDatabase();
  const store = await findStoreForUser(user, storeId, "name");
  if (!store) return { error: "Loja não encontrada ou sem acesso." };

  try {
    const result = await importUsdAdSpendSheetForStore({
      workspaceId: user.workspaceId,
      storeId,
      userId: user.id,
    });
    if (result.imported === 0) {
      return {
        error:
          "Esta loja não tem linhas de ad spend na folha Excel (só Atelier Lorrain foi enviada).",
      };
    }
    revalidatePath("/anuncios");
    revalidatePath("/dashboard");
    revalidatePath("/financas");
    revalidatePath("/metricas");
    return { ok: true, deleted: result.imported };
  } catch (e) {
    return {
      error:
        e instanceof Error ? e.message : "Falha ao importar o ad spend da folha.",
    };
  }
}

const ROLES_PURGE = ["owner", "admin"];
const PURGE_CONFIRM = "DELETE AD SPEND";

/** Wipes every ad-spend row in the workspace (manual + leftover API days). */
export async function clearAllAdSpendAction(
  _prev: AdSpendState,
  formData: FormData,
): Promise<AdSpendState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_PURGE.includes(user.role)) {
    return { error: "Only the owner or an admin can clear ad spend." };
  }

  const confirm = String(formData.get("confirm") ?? "").trim();
  if (confirm !== PURGE_CONFIRM) {
    return { error: `Type ${PURGE_CONFIRM} to confirm.` };
  }

  await connectToDatabase();
  const result = await purgeWorkspaceAdSpend(user.workspaceId);

  revalidatePath("/anuncios");
  revalidatePath("/dashboard");
  revalidatePath("/financas");
  revalidatePath("/metricas");
  revalidatePath("/decisao");
  revalidatePath("/notas");
  invalidateWorkspaceMetricsCache(user.workspaceId);
  return {
    ok: true,
    deleted: result.manualAdSpend + result.adCampaignDays,
  };
}
