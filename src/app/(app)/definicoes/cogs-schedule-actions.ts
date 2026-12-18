"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Store } from "@/models/Store";
import { parseDateInput } from "@/lib/period";
import { findStoreForUser } from "@/lib/store-scope";
import { parseLocaleNumber } from "@/lib/parse-number";
import { isValidCogsPercent } from "@/lib/cogs-percent";
import {
  resolveCogsScheduleForDateKey,
  shiftDateKey,
  sortCogsSchedule,
  type CogsScheduleEntry,
} from "@/lib/cogs-schedule";
import {
  persistStoreCogsSchedule,
  recalculateCogsScheduleWindow,
  seedStoreCogsSchedule,
  storeCogsFloorKey,
} from "@/lib/cogs-schedule-persist";
import { invalidateWorkspaceMetricsCache } from "@/lib/metrics-summary-cache";

export type CogsScheduleState = { ok?: boolean; error?: string };

const ROLES_EDIT = ["owner", "admin", "editor"];

const STORE_SELECT =
  "cogsMode cogsPercent cogsPercentIncludesEuFee cogsSchedule importStartDate createdAt ianaTimezone workspaceId";

function revalidateCogsPaths() {
  revalidatePath("/definicoes");
  revalidatePath("/dashboard");
  revalidatePath("/financas");
  revalidatePath("/metricas");
  revalidatePath("/cogs");
  revalidatePath("/pedidos");
}

const entrySchema = z.object({
  storeId: z.string().trim().min(1),
  effectiveFromKey: z.string().trim().min(1),
  cogsPercent: z.number().min(0).max(100),
  cogsPercentIncludesEuFee: z.boolean(),
});

export async function addCogsScheduleEntryAction(
  _prev: CogsScheduleState,
  formData: FormData,
): Promise<CogsScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change COGS." };
  }

  const parsed = entrySchema.safeParse({
    storeId: formData.get("storeId"),
    effectiveFromKey: String(formData.get("effectiveFromKey") ?? ""),
    cogsPercent: parseLocaleNumber(formData.get("cogsPercent")),
    cogsPercentIncludesEuFee:
      formData.get("cogsPercentIncludesEuFee") === "on",
  });
  if (!parsed.success || !isValidCogsPercent(parsed.data.cogsPercent)) {
    return { error: parsed.success ? "Enter a COGS % from 0 to 100." : (parsed.error.issues[0]?.message ?? "Invalid data.") };
  }
  const d = parsed.data;
  if (!parseDateInput(d.effectiveFromKey)) return { error: "Invalid date." };
  const untilKey = String(formData.get("effectiveUntilKey") ?? "").trim();
  if (untilKey) {
    if (!parseDateInput(untilKey)) return { error: "Invalid end date." };
    if (untilKey < d.effectiveFromKey) {
      return { error: "The end date can’t be before the start date." };
    }
  }

  await connectToDatabase();
  const store = await findStoreForUser(user, d.storeId, STORE_SELECT);
  if (!store) return { error: "Store not found or no access." };

  const floorKey = storeCogsFloorKey(store);
  if (d.effectiveFromKey < floorKey) {
    return { error: `The cost structure can only apply from ${floorKey} (store start).` };
  }

  let schedule = await seedStoreCogsSchedule(store);
  if (schedule.some((e) => e.effectiveFromKey === d.effectiveFromKey)) {
    return { error: "A cost structure already exists for this date. Edit that row or pick another day." };
  }

  const resumeFromKey = untilKey ? shiftDateKey(untilKey, 1) : null;
  const previousOnUntil = untilKey
    ? resolveCogsScheduleForDateKey(
        schedule,
        {
          cogsPercent: store.cogsPercent,
          cogsPercentIncludesEuFee: store.cogsPercentIncludesEuFee,
        },
        untilKey,
        floorKey,
      )
    : null;
  const nextAfterPrevious = previousOnUntil
    ? schedule.find((e) => e.effectiveFromKey > previousOnUntil.effectiveFromKey)
        ?.effectiveFromKey ?? null
    : null;

  const newEntry: CogsScheduleEntry = {
    effectiveFromKey: d.effectiveFromKey,
    cogsPercent: d.cogsPercent,
    cogsPercentIncludesEuFee: d.cogsPercentIncludesEuFee,
  };
  schedule = sortCogsSchedule([...schedule, newEntry]);

  if (
    resumeFromKey &&
    previousOnUntil &&
    (!nextAfterPrevious || nextAfterPrevious > resumeFromKey) &&
    !schedule.some((e) => e.effectiveFromKey === resumeFromKey)
  ) {
    schedule = sortCogsSchedule([
      ...schedule,
      {
        effectiveFromKey: resumeFromKey,
        cogsPercent: previousOnUntil.cogsPercent,
        cogsPercentIncludesEuFee: previousOnUntil.cogsPercentIncludesEuFee,
      },
    ]);
  }

  await persistStoreCogsSchedule(d.storeId, schedule);
  await Store.updateOne({ _id: store._id }, { $set: { cogsMode: "percent" } });
  await recalculateCogsScheduleWindow(d.storeId, schedule, d.effectiveFromKey);
  if (resumeFromKey) {
    await recalculateCogsScheduleWindow(d.storeId, schedule, resumeFromKey);
  }
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateCogsPaths();
  return { ok: true };
}

export async function updateCogsScheduleEntryAction(
  _prev: CogsScheduleState,
  formData: FormData,
): Promise<CogsScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change COGS." };
  }

  const parsed = entrySchema.safeParse({
    storeId: formData.get("storeId"),
    effectiveFromKey: String(formData.get("effectiveFromKey") ?? ""),
    cogsPercent: parseLocaleNumber(formData.get("cogsPercent")),
    cogsPercentIncludesEuFee:
      formData.get("cogsPercentIncludesEuFee") === "on",
  });
  if (!parsed.success || !isValidCogsPercent(parsed.data.cogsPercent)) {
    return { error: "Enter a COGS % from 0 to 100." };
  }
  const d = parsed.data;
  const nextFromKey = String(formData.get("nextEffectiveFromKey") ?? "").trim();
  if (!parseDateInput(nextFromKey || d.effectiveFromKey)) {
    return { error: "Invalid date." };
  }

  await connectToDatabase();
  const store = await findStoreForUser(user, d.storeId, STORE_SELECT);
  if (!store) return { error: "Store not found or no access." };

  const floorKey = storeCogsFloorKey(store);
  const startKey = nextFromKey || d.effectiveFromKey;
  if (startKey < floorKey) {
    return { error: `The cost structure can only apply from ${floorKey} (store start).` };
  }

  const schedule = await seedStoreCogsSchedule(store);
  const idx = schedule.findIndex((e) => e.effectiveFromKey === d.effectiveFromKey);
  if (idx < 0) return { error: "Cost structure not found." };
  if (
    startKey !== d.effectiveFromKey &&
    schedule.some((e) => e.effectiveFromKey === startKey)
  ) {
    return { error: "A cost structure already exists for this date. Edit that row or pick another day." };
  }

  schedule[idx] = {
    effectiveFromKey: startKey,
    cogsPercent: d.cogsPercent,
    cogsPercentIncludesEuFee: d.cogsPercentIncludesEuFee,
  };
  const next = sortCogsSchedule(schedule);
  await persistStoreCogsSchedule(d.storeId, next);
  const recalcFrom =
    startKey < d.effectiveFromKey ? startKey : d.effectiveFromKey;
  await applyRangeFrom(d.storeId, next, recalcFrom);
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateCogsPaths();
  return { ok: true };
}

async function applyRangeFrom(
  storeId: string,
  schedule: CogsScheduleEntry[],
  fromKey: string,
) {
  await recalculateCogsScheduleWindow(storeId, schedule, fromKey);
}

const deleteSchema = z.object({
  storeId: z.string().trim().min(1),
  effectiveFromKey: z.string().trim().min(1),
});

export async function deleteCogsScheduleEntryAction(
  _prev: CogsScheduleState,
  formData: FormData,
): Promise<CogsScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change COGS." };
  }

  const parsed = deleteSchema.safeParse({
    storeId: formData.get("storeId"),
    effectiveFromKey: String(formData.get("effectiveFromKey") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid data." };
  }
  const d = parsed.data;

  await connectToDatabase();
  const store = await findStoreForUser(user, d.storeId, STORE_SELECT);
  if (!store) return { error: "Store not found or no access." };

  const schedule = await seedStoreCogsSchedule(store);
  if (schedule.length <= 1) {
    return { error: "You can’t remove the only recorded cost structure." };
  }
  const removed = schedule.find((e) => e.effectiveFromKey === d.effectiveFromKey);
  if (!removed) return { error: "Cost structure not found." };

  const next = schedule.filter((e) => e.effectiveFromKey !== d.effectiveFromKey);
  await persistStoreCogsSchedule(d.storeId, next);
  // Recalc from the removed start so later days fall back to the previous structure.
  await recalculateCogsScheduleWindow(d.storeId, next, d.effectiveFromKey);
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateCogsPaths();
  return { ok: true };
}
