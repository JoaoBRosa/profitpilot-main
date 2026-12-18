import "server-only";
import { Store } from "@/models/Store";
import {
  ensureCogsSchedule,
  latestCogsScheduleEntry,
  sortCogsSchedule,
  type CogsScheduleEntry,
} from "@/lib/cogs-schedule";
import {
  applyCogsScheduleRangeToStoreOrders,
  applyRevenuePercentCogsToStoreOrders,
} from "@/lib/apply-percent-cogs";
import {
  dateKeyInTimezone,
  importDateKey,
  normalizeStoreTimezone,
} from "@/lib/store-timezone";

export function storeCogsFloorKey(store: {
  importStartDate?: Date | null;
  createdAt?: Date | null;
  ianaTimezone?: string | null;
}): string {
  const tz = normalizeStoreTimezone(store.ianaTimezone);
  return (
    importDateKey(store.importStartDate, store.createdAt, tz) ??
    dateKeyInTimezone(new Date(store.createdAt ?? Date.now()), tz)
  );
}

export async function persistStoreCogsSchedule(
  storeId: string,
  schedule: CogsScheduleEntry[],
): Promise<CogsScheduleEntry[]> {
  const sorted = sortCogsSchedule(schedule);
  const latest = latestCogsScheduleEntry(sorted);
  await Store.updateOne(
    { _id: storeId },
    {
      $set: {
        cogsSchedule: sorted,
        ...(latest
          ? {
              cogsPercent: latest.cogsPercent,
              cogsPercentIncludesEuFee: latest.cogsPercentIncludesEuFee,
            }
          : {}),
      },
    },
  );
  return sorted;
}

export async function seedStoreCogsSchedule(store: {
  _id: { toString(): string };
  cogsPercent?: number | null;
  cogsPercentIncludesEuFee?: boolean | null;
  cogsSchedule?: CogsScheduleEntry[] | null;
  importStartDate?: Date | null;
  createdAt?: Date | null;
  ianaTimezone?: string | null;
}): Promise<CogsScheduleEntry[]> {
  const floorKey = storeCogsFloorKey(store);
  return ensureCogsSchedule(
    store.cogsSchedule,
    {
      cogsPercent: store.cogsPercent,
      cogsPercentIncludesEuFee: store.cogsPercentIncludesEuFee,
    },
    floorKey,
  );
}

/** Recalc stored percent COGS for one dated window, then refresh P&L inputs. */
export async function recalculateCogsScheduleWindow(
  storeId: string,
  schedule: CogsScheduleEntry[],
  fromKey: string,
): Promise<number> {
  return applyCogsScheduleRangeToStoreOrders(storeId, schedule, fromKey);
}

export async function recalculateAllPercentCogs(
  storeId: string,
): Promise<number> {
  return applyRevenuePercentCogsToStoreOrders(storeId);
}
