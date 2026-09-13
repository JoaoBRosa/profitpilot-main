import "server-only";
import mongoose, { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { OtherIncome } from "@/models/OtherIncome";
import {
  type ExpenseFrequency,
  expenseFrequencyLabel,
} from "@/lib/expense-constants";
import {
  type OtherIncomeCategory,
  otherIncomeCategoryLabel,
} from "@/lib/other-income-constants";
import {
  expenseAmountForDay,
  expenseAmountForPeriod,
} from "@/lib/expense-proration";
import type { ResolvedPeriod } from "@/lib/period";
import { parseDateInput } from "@/lib/period";
import { convertExpenseToBase } from "@/lib/expenses";
import { formatCurrency } from "@/lib/utils";

type PeriodSlice = Pick<ResolvedPeriod, "start" | "end" | "specificDates">;

export type OtherIncomeRow = {
  id: string;
  name: string;
  category: OtherIncomeCategory;
  categoryLabel: string;
  frequency: ExpenseFrequency;
  frequencyLabel: string;
  amountFmt: string;
  amountBaseFmt: string;
  amount: number;
  amountBase: number;
  currency: string;
  storeId: string | null;
  storeName: string | null;
  startDateKey: string;
  endDateKey: string | null;
  recurring: boolean;
};

export { otherIncomeCategoryLabel, expenseFrequencyLabel as otherIncomeFrequencyLabel };

export async function listWorkspaceOtherIncome(
  workspaceId: string,
  storeNames: Map<string, string>,
  baseCurrency: string,
): Promise<OtherIncomeRow[]> {
  await connectToDatabase();
  const wsOid = new mongoose.Types.ObjectId(workspaceId);
  const rows = await OtherIncome.find({
    workspaceId: wsOid,
    deletedAt: null,
  })
    .sort({ startDateKey: -1, name: 1 })
    .lean();

  return rows.map((e) => {
    const storeId = e.storeId ? String(e.storeId) : null;
    const fmt = (v: number) => formatCurrency(v, e.currency ?? "EUR");
    const fmtBase = (v: number) => formatCurrency(v, baseCurrency);
    return {
      id: String(e._id),
      name: e.name,
      category: e.category as OtherIncomeCategory,
      categoryLabel: otherIncomeCategoryLabel(e.category as OtherIncomeCategory),
      frequency: e.frequency as ExpenseFrequency,
      frequencyLabel: expenseFrequencyLabel(e.frequency as ExpenseFrequency),
      amountFmt: fmt(e.amount),
      amountBaseFmt: fmtBase(e.amountBase),
      amount: e.amount,
      amountBase: e.amountBase,
      currency: (e.currency ?? "EUR").toUpperCase(),
      storeId,
      storeName: storeId ? (storeNames.get(storeId) ?? null) : null,
      startDateKey: e.startDateKey,
      endDateKey: e.endDateKey ?? null,
      recurring: Boolean(e.recurring),
    };
  });
}

type OtherIncomeLean = {
  storeId?: Types.ObjectId | null;
  amountBase: number;
  frequency: string;
  startDateKey: string;
  endDateKey?: string | null;
};

function matchesIncomeScope(
  e: OtherIncomeLean,
  storeId?: string | null,
  workspaceOnly = false,
): boolean {
  const eStoreId = e.storeId ? String(e.storeId) : null;
  if (workspaceOnly) return eStoreId === null;
  if (storeId) return eStoreId === storeId;
  return true;
}

function sumIncomeForScope(
  rows: OtherIncomeLean[],
  period: PeriodSlice,
  storeId?: string | null,
  workspaceOnly = false,
): number {
  let total = 0;
  for (const e of rows) {
    if (!matchesIncomeScope(e, storeId, workspaceOnly)) continue;
    total += expenseAmountForPeriod(
      {
        amountBase: e.amountBase,
        frequency: e.frequency as ExpenseFrequency,
        startDateKey: e.startDateKey,
        endDateKey: e.endDateKey,
      },
      period.start,
      period.end,
    );
  }
  return total;
}

export type OtherIncomeLeanRow = OtherIncomeLean;

export async function loadWorkspaceOtherIncomeLean(
  workspaceId: Types.ObjectId | string,
): Promise<OtherIncomeLean[]> {
  await connectToDatabase();
  const wsOid =
    workspaceId instanceof Types.ObjectId
      ? workspaceId
      : new mongoose.Types.ObjectId(workspaceId);
  return OtherIncome.find({ workspaceId: wsOid, deletedAt: null })
    .select("storeId amountBase frequency startDateKey endDateKey")
    .lean();
}

export function sumLoadedOtherIncome(
  rows: OtherIncomeLean[],
  period: PeriodSlice,
  storeId?: string | null,
): number {
  return sumIncomeForScope(rows, period, storeId);
}

export function sumLoadedOtherIncomeForDay(
  rows: OtherIncomeLean[],
  dateKey: string,
  storeId?: string | null,
): number {
  let total = 0;
  for (const e of rows) {
    if (!matchesIncomeScope(e, storeId)) continue;
    total += expenseAmountForDay(
      {
        amountBase: e.amountBase,
        frequency: e.frequency as ExpenseFrequency,
        startDateKey: e.startDateKey,
        endDateKey: e.endDateKey,
      },
      dateKey,
    );
  }
  return total;
}

export function sumWorkspaceOtherIncomeForDay(
  rows: OtherIncomeLean[],
  dateKey: string,
): number {
  const day = parseDateInput(dateKey);
  if (!day) return 0;
  const slice: PeriodSlice = {
    start: new Date(day.getFullYear(), day.getMonth(), day.getDate()),
    end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999),
  };
  return sumIncomeForScope(rows, slice, undefined, true);
}

export function sumLoadedOtherIncomeByStore(
  rows: OtherIncomeLean[],
  period: PeriodSlice,
  storeIds: string[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const sid of storeIds) {
    out.set(sid, sumIncomeForScope(rows, period, sid));
  }
  return out;
}

export async function sumOtherIncomeForPeriod(
  workspaceId: Types.ObjectId,
  period: PeriodSlice,
  storeId?: string | null,
): Promise<number> {
  await connectToDatabase();
  const rows = await OtherIncome.find({
    workspaceId,
    deletedAt: null,
  })
    .select("storeId amountBase frequency startDateKey endDateKey")
    .lean();

  if (!storeId) {
    return sumIncomeForScope(rows, period);
  }
  return sumIncomeForScope(rows, period, storeId);
}

export async function sumOtherIncomeByStore(
  workspaceId: Types.ObjectId,
  period: PeriodSlice,
  storeIds: Types.ObjectId[],
): Promise<Map<string, number>> {
  await connectToDatabase();
  const rows = await OtherIncome.find({
    workspaceId,
    deletedAt: null,
  })
    .select("storeId amountBase frequency startDateKey endDateKey")
    .lean();

  const out = new Map<string, number>();
  for (const sid of storeIds) {
    out.set(String(sid), sumIncomeForScope(rows, period, String(sid)));
  }
  return out;
}

export { convertExpenseToBase as convertOtherIncomeToBase };
