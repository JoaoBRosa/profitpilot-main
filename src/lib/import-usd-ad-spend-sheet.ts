import "server-only";
import mongoose from "mongoose";
import { ManualAdSpend } from "@/models/ManualAdSpend";
import { Store } from "@/models/Store";
import { Workspace } from "@/models/Workspace";
import { buildAdSpendDayFromLines } from "@/lib/ad-spend-save";
import type { AdSpendLineInput } from "@/lib/ad-spend-platforms";
import { invalidateWorkspaceMetricsCache } from "@/lib/metrics-summary-cache";
import {
  sheetDaysForStoreName,
  totalUsdFromDay,
  type UsdAdSpendDay,
} from "@/lib/usd-ad-spend-sheet";

export type ImportUsdSheetResult = {
  storeId: string;
  storeName: string;
  imported: number;
  skipped: number;
  days: string[];
};

function linesFromSheetDay(day: UsdAdSpendDay): AdSpendLineInput[] {
  const lines: AdSpendLineInput[] = [];
  if (day.metaUsd > 0) {
    lines.push({
      platform: "meta",
      spend: day.metaUsd,
      extraFeeFixed: 0,
      agencyFeePercent: 0,
      inputCurrency: "USD",
    });
  }
  if (day.googleUsd > 0) {
    lines.push({
      platform: "google",
      spend: day.googleUsd,
      extraFeeFixed: 0,
      agencyFeePercent: 0,
      inputCurrency: "USD",
    });
  }
  return lines;
}

export async function importUsdAdSpendSheetForStore(opts: {
  workspaceId: string;
  storeId: string;
  userId?: string;
}): Promise<ImportUsdSheetResult> {
  const store = await Store.findOne({
    _id: opts.storeId,
    workspaceId: opts.workspaceId,
    deletedAt: null,
  })
    .select("name workspaceId")
    .lean();
  if (!store) {
    throw new Error("Loja não encontrada.");
  }

  const days = sheetDaysForStoreName(store.name);
  const empty: ImportUsdSheetResult = {
    storeId: String(store._id),
    storeName: store.name,
    imported: 0,
    skipped: 0,
    days: [],
  };
  if (days.length === 0) return empty;

  const workspace = await Workspace.findById(opts.workspaceId)
    .select("baseCurrency")
    .lean();
  const baseCurrency = workspace?.baseCurrency ?? "EUR";
  const updatedBy = opts.userId
    ? new mongoose.Types.ObjectId(opts.userId)
    : null;

  const importedKeys: string[] = [];
  let skipped = 0;

  await Promise.all(
    days.map(async (day) => {
      const usd = totalUsdFromDay(day);
      const platformLines = linesFromSheetDay(day);
      if (usd <= 0 || platformLines.length === 0) {
        skipped += 1;
        return;
      }

      const existing = await ManualAdSpend.findOne({
        storeId: store._id,
        dateKey: day.dateKey,
      })
        .select("inputAmount inputCurrency amount")
        .lean();
      if (
        existing &&
        (existing.inputCurrency ?? "").toUpperCase() === "USD" &&
        Number(existing.inputAmount) === usd
      ) {
        skipped += 1;
        return;
      }

      const built = await buildAdSpendDayFromLines(
        platformLines,
        "USD",
        baseCurrency,
        day.dateKey,
      );

      await ManualAdSpend.findOneAndUpdate(
        { storeId: store._id, dateKey: day.dateKey },
        {
          $set: {
            workspaceId: store.workspaceId ?? opts.workspaceId,
            storeId: store._id,
            dateKey: day.dateKey,
            amount: built.amount,
            currency: baseCurrency,
            inputAmount: built.inputAmount,
            inputCurrency: "USD",
            fxRate: built.fxRate,
            extraFee: built.extraFee,
            inputExtraFee: built.inputExtraFee,
            lines: built.lines,
            source: "manual",
            ...(updatedBy ? { updatedBy } : {}),
          },
        },
        { upsert: true, new: true },
      );
      importedKeys.push(day.dateKey);
    }),
  );

  if (importedKeys.length > 0) {
    invalidateWorkspaceMetricsCache(opts.workspaceId);
  }
  return {
    storeId: String(store._id),
    storeName: store.name,
    imported: importedKeys.length,
    skipped,
    days: importedKeys,
  };
}

export async function importUsdAdSpendSheetForWorkspace(opts: {
  workspaceId: string;
  userId?: string;
  storeId?: string;
}): Promise<{ results: ImportUsdSheetResult[]; imported: number }> {
  const filter: Record<string, unknown> = {
    workspaceId: opts.workspaceId,
    deletedAt: null,
    status: { $ne: "archived" },
  };
  if (opts.storeId) filter._id = opts.storeId;

  const stores = await Store.find(filter).select("name").lean();
  const results: ImportUsdSheetResult[] = [];
  for (const store of stores) {
    if (sheetDaysForStoreName(store.name).length === 0) continue;
    results.push(
      await importUsdAdSpendSheetForStore({
        workspaceId: opts.workspaceId,
        storeId: String(store._id),
        userId: opts.userId,
      }),
    );
  }
  return {
    results,
    imported: results.reduce((s, r) => s + r.imported, 0),
  };
}
