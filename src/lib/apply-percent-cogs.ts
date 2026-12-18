import "server-only";
import mongoose, { type Types } from "mongoose";
import { Order } from "@/models/Order";
import { Store } from "@/models/Store";
import {
  cogsFromRevenuePercent,
  isValidCogsPercent,
  orderGrossRevenueAmount,
} from "@/lib/cogs-percent";
import {
  ensureCogsSchedule,
  nextCogsScheduleFromKey,
  resolveCogsScheduleForDateKey,
  type CogsScheduleEntry,
} from "@/lib/cogs-schedule";
import {
  dateKeyInTimezone,
  importDateKey,
  normalizeStoreTimezone,
} from "@/lib/store-timezone";

function storeObjectId(storeId: Types.ObjectId | string): Types.ObjectId {
  return typeof storeId === "string"
    ? new mongoose.Types.ObjectId(storeId)
    : storeId;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

type ApplyRange = {
  fromKey?: string | null;
  /** Exclusive end date. Null/undefined = no end. */
  untilKey?: string | null;
};

/**
 * Apply COGS = % of gross revenue using the store’s dated cost structures.
 * Orders with manual per-order COGS are left unchanged.
 * Existing orders outside the requested range keep their stored COGS.
 */
export async function applyRevenuePercentCogsToStoreOrders(
  storeId: Types.ObjectId | string,
  cogsPercent?: number | null,
  range?: ApplyRange,
): Promise<number> {
  const store = await Store.findById(storeObjectId(storeId))
    .select(
      "cogsMode cogsPercent cogsPercentIncludesEuFee cogsSchedule importStartDate createdAt ianaTimezone",
    )
    .lean();
  if (!store) return 0;

  const tz = normalizeStoreTimezone(store.ianaTimezone);
  const floorKey =
    importDateKey(store.importStartDate, store.createdAt, tz) ??
    dateKeyInTimezone(new Date(store.createdAt ?? Date.now()), tz);

  const fallbackPercent = isValidCogsPercent(cogsPercent)
    ? cogsPercent
    : store.cogsPercent;
  const schedule = ensureCogsSchedule(
    store.cogsSchedule as CogsScheduleEntry[] | undefined,
    {
      cogsPercent: fallbackPercent,
      cogsPercentIncludesEuFee: store.cogsPercentIncludesEuFee,
    },
    floorKey,
  );
  if (schedule.length === 0 && !isValidCogsPercent(fallbackPercent)) return 0;

  const orders = await Order.find({
    storeId: storeObjectId(storeId),
    $or: [{ manualCogs: null }, { manualCogs: { $exists: false } }],
  })
    .select("orderDate netRevenue refunded amountsBase")
    .lean();

  const bulk: mongoose.mongo.AnyBulkWriteOperation[] = [];
  for (const order of orders) {
    const dateKey = dateKeyInTimezone(new Date(order.orderDate), tz);
    if (range?.fromKey && dateKey < range.fromKey) continue;
    if (range?.untilKey && dateKey >= range.untilKey) continue;

    const entry = resolveCogsScheduleForDateKey(
      schedule,
      {
        cogsPercent: fallbackPercent,
        cogsPercentIncludesEuFee: store.cogsPercentIncludesEuFee,
      },
      dateKey,
      floorKey,
    );
    const percent = entry?.cogsPercent ?? fallbackPercent;
    if (!isValidCogsPercent(percent)) continue;

    const cogs = cogsFromRevenuePercent(
      orderGrossRevenueAmount(order.netRevenue, order.refunded),
      percent,
    );
    const amounts = order.amountsBase as
      | { netRevenue?: number; refunded?: number }
      | undefined;
    const baseCogs = cogsFromRevenuePercent(
      orderGrossRevenueAmount(
        amounts?.netRevenue ?? order.netRevenue,
        amounts?.refunded ?? order.refunded,
      ),
      percent,
    );

    bulk.push({
      updateOne: {
        filter: { _id: order._id },
        update: {
          $set: {
            cogs,
            "amountsBase.cogs": Math.round(num(baseCogs) * 100) / 100,
          },
        },
      },
    });
  }

  if (bulk.length === 0) return 0;
  await Order.bulkWrite(bulk, { ordered: false });
  return bulk.length;
}

/** Recalculate stored percent COGS for one dated structure’s window. */
export async function applyCogsScheduleRangeToStoreOrders(
  storeId: Types.ObjectId | string,
  schedule: CogsScheduleEntry[],
  fromKey: string,
): Promise<number> {
  return applyRevenuePercentCogsToStoreOrders(storeId, null, {
    fromKey,
    untilKey: nextCogsScheduleFromKey(schedule, fromKey),
  });
}
