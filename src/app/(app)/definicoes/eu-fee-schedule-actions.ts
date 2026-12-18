"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { parseDateInput } from "@/lib/period";
import { findStoreForUser } from "@/lib/store-scope";
import { parseLocaleNumber } from "@/lib/parse-number";
import { shiftDateKey } from "@/lib/cogs-schedule";
import {
  isValidEuFeeAmount,
  resolveEuFeeEurForDateKey,
  sortEuFeeSchedule,
  type EuFeeScheduleEntry,
} from "@/lib/eu-fee-schedule";
import {
  persistStoreEuFeeSchedule,
  seedStoreEuFeeSchedule,
} from "@/lib/eu-fee-schedule-persist";
import { storeCogsFloorKey } from "@/lib/cogs-schedule-persist";
import { invalidateWorkspaceMetricsCache } from "@/lib/metrics-summary-cache";

export type EuFeeScheduleState = { ok?: boolean; error?: string };

const ROLES_EDIT = ["owner", "admin", "editor"];

const STORE_SELECT =
  "euFeeSchedule importStartDate createdAt ianaTimezone workspaceId";

function revalidateEuFeePaths() {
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
  feePerOrderEur: z.number().min(0).max(100),
});

export async function addEuFeeScheduleEntryAction(
  _prev: EuFeeScheduleState,
  formData: FormData,
): Promise<EuFeeScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change the EU fee." };
  }

  const parsed = entrySchema.safeParse({
    storeId: formData.get("storeId"),
    effectiveFromKey: String(formData.get("effectiveFromKey") ?? ""),
    feePerOrderEur: parseLocaleNumber(formData.get("feePerOrderEur")),
  });
  if (!parsed.success || !isValidEuFeeAmount(parsed.data.feePerOrderEur)) {
    return {
      error: parsed.success
        ? "Enter an EU fee from 0 to 100 euros."
        : (parsed.error.issues[0]?.message ?? "Invalid data."),
    };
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
    return { error: `The EU fee can only apply from ${floorKey} (store start).` };
  }

  let schedule = seedStoreEuFeeSchedule(store);
  if (schedule.some((e) => e.effectiveFromKey === d.effectiveFromKey)) {
    return {
      error:
        "An EU fee already exists for this date. Edit that row or pick another day.",
    };
  }

  const resumeFromKey = untilKey ? shiftDateKey(untilKey, 1) : null;
  const previousOnUntil = untilKey
    ? resolveEuFeeEurForDateKey(schedule, untilKey)
    : null;
  const nextAfterPrevious = previousOnUntil != null && untilKey
    ? schedule.find((e) => e.effectiveFromKey > untilKey)?.effectiveFromKey ??
      null
    : null;

  const newEntry: EuFeeScheduleEntry = {
    effectiveFromKey: d.effectiveFromKey,
    feePerOrderEur: d.feePerOrderEur,
  };
  schedule = sortEuFeeSchedule([...schedule, newEntry]);

  if (
    resumeFromKey &&
    previousOnUntil != null &&
    (!nextAfterPrevious || nextAfterPrevious > resumeFromKey) &&
    !schedule.some((e) => e.effectiveFromKey === resumeFromKey)
  ) {
    schedule = sortEuFeeSchedule([
      ...schedule,
      {
        effectiveFromKey: resumeFromKey,
        feePerOrderEur: previousOnUntil,
      },
    ]);
  }

  await persistStoreEuFeeSchedule(d.storeId, schedule);
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateEuFeePaths();
  return { ok: true };
}

export async function updateEuFeeScheduleEntryAction(
  _prev: EuFeeScheduleState,
  formData: FormData,
): Promise<EuFeeScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change the EU fee." };
  }

  const parsed = entrySchema.safeParse({
    storeId: formData.get("storeId"),
    effectiveFromKey: String(formData.get("effectiveFromKey") ?? ""),
    feePerOrderEur: parseLocaleNumber(formData.get("feePerOrderEur")),
  });
  if (!parsed.success || !isValidEuFeeAmount(parsed.data.feePerOrderEur)) {
    return { error: "Enter an EU fee from 0 to 100 euros." };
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
  if (startKey < floorKey && startKey !== d.effectiveFromKey) {
    return { error: `The EU fee can only apply from ${floorKey} (store start).` };
  }

  const schedule = seedStoreEuFeeSchedule(store);
  const idx = schedule.findIndex((e) => e.effectiveFromKey === d.effectiveFromKey);
  if (idx < 0) return { error: "EU fee row not found." };
  if (
    startKey !== d.effectiveFromKey &&
    schedule.some((e) => e.effectiveFromKey === startKey)
  ) {
    return {
      error:
        "An EU fee already exists for this date. Edit that row or pick another day.",
    };
  }

  schedule[idx] = {
    effectiveFromKey: startKey,
    feePerOrderEur: d.feePerOrderEur,
  };
  await persistStoreEuFeeSchedule(d.storeId, sortEuFeeSchedule(schedule));
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateEuFeePaths();
  return { ok: true };
}

const deleteSchema = z.object({
  storeId: z.string().trim().min(1),
  effectiveFromKey: z.string().trim().min(1),
});

export async function deleteEuFeeScheduleEntryAction(
  _prev: EuFeeScheduleState,
  formData: FormData,
): Promise<EuFeeScheduleState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to change the EU fee." };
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

  const schedule = seedStoreEuFeeSchedule(store);
  if (schedule.length <= 1) {
    return { error: "You can’t remove the only recorded EU fee." };
  }
  const removed = schedule.find((e) => e.effectiveFromKey === d.effectiveFromKey);
  if (!removed) return { error: "EU fee row not found." };

  const next = schedule.filter((e) => e.effectiveFromKey !== d.effectiveFromKey);
  await persistStoreEuFeeSchedule(d.storeId, next);
  if (user.workspaceId) invalidateWorkspaceMetricsCache(user.workspaceId);
  revalidateEuFeePaths();
  return { ok: true };
}
