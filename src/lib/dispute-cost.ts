import "server-only";
import type { Types } from "mongoose";
import { Dispute } from "@/models/Dispute";
import { Order } from "@/models/Order";
import { Store } from "@/models/Store";
import { Workspace } from "@/models/Workspace";
import { orderDateMatch, type ResolvedPeriod } from "@/lib/period";
import {
  dateKeyInTimezone,
  DEFAULT_STORE_TIMEZONE,
  orderDateMatchInTimezone,
} from "@/lib/store-timezone";
import { convertToBaseCurrency } from "@/lib/fx";
import {
  isWonDispute,
  wonChargebackRevenueDateKey,
} from "@/lib/won-chargeback";

export { isWonDispute, wonChargebackRevenueDateKey } from "@/lib/won-chargeback";

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

type DateSlice = Pick<ResolvedPeriod, "start" | "end" | "specificDates">;

/** Disputa ganha pelo merchant — montante entra em REV, não como custo. */
export function disputeCountsAsCost(status?: string | null): boolean {
  return !isWonDispute(status);
}

/**
 * Chargeback efectivo: montante da disputa menos reembolso já reflectido
 * na order (evita dupla contagem quando a Shopify depois marca refund).
 */
export function effectiveChargebackAmount(
  disputeAmount: number,
  orderRefunded: number,
): number {
  return Math.max(0, num(disputeAmount) - num(orderRefunded));
}

function dateFieldMatch(
  field: "initiatedAt" | "finalizedAt",
  slice: DateSlice,
  storeTz?: string | null,
): Record<string, unknown> {
  if (storeTz) {
    const m = orderDateMatchInTimezone(slice, storeTz);
    if ("orderDate" in m) return { [field]: m.orderDate };
    if ("$or" in m) {
      return {
        $or: (m.$or as Array<{ orderDate: unknown }>).map((clause) => ({
          [field]: clause.orderDate,
        })),
      };
    }
  }
  const m = orderDateMatch(slice);
  if ("orderDate" in m) return { [field]: m.orderDate };
  if ("$or" in m) {
    return {
      $or: (m.$or as Array<{ orderDate: unknown }>).map((clause) => ({
        [field]: clause.orderDate,
      })),
    };
  }
  return {
    [field]: { $gte: slice.start, $lte: slice.end },
  };
}

function initiatedAtMatch(
  slice: DateSlice,
  storeTz?: string | null,
): Record<string, unknown> {
  return dateFieldMatch("initiatedAt", slice, storeTz);
}

function finalizedAtMatch(
  slice: DateSlice,
  storeTz?: string | null,
): Record<string, unknown> {
  return dateFieldMatch("finalizedAt", slice, storeTz);
}

type DisputeLean = {
  storeId: Types.ObjectId;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  orderShopifyId?: string | null;
  initiatedAt: Date;
};

async function resolveBaseCurrency(
  storeIds: Types.ObjectId[],
  explicit?: string | null,
): Promise<string> {
  if (explicit && explicit.trim().length === 3) return explicit.toUpperCase();
  if (!storeIds.length) return "EUR";
  const store = await Store.findById(storeIds[0]).select("workspaceId").lean();
  if (!store?.workspaceId) return "EUR";
  const ws = await Workspace.findById(store.workspaceId)
    .select("baseCurrency")
    .lean();
  return (ws?.baseCurrency ?? "EUR").toUpperCase();
}

async function disputeAmountInBase(
  amount: number,
  currency: string | null | undefined,
  initiatedAt: Date,
  baseCurrency: string,
  storeTz?: string | null,
): Promise<number> {
  const from = (currency ?? baseCurrency).toUpperCase();
  const to = baseCurrency.toUpperCase();
  if (!(amount > 0) || from === to) return amount;
  const dateKey = storeTz
    ? dateKeyInTimezone(initiatedAt, storeTz)
    : initiatedAt.toISOString().slice(0, 10);
  const fx = await convertToBaseCurrency(amount, from, to, dateKey);
  return fx.amountBase;
}

async function netChargebacksFromDisputes(
  disputes: DisputeLean[],
  storeIds: Types.ObjectId[],
  baseCurrency: string,
  storeTz?: string | null,
): Promise<{ byStore: Map<string, number>; total: number }> {
  const byStore = new Map<string, number>();
  if (!disputes.length) return { byStore, total: 0 };

  const orderIds = [
    ...new Set(
      disputes
        .map((d) => d.orderShopifyId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const refundByOrder = new Map<string, number>();
  if (orderIds.length) {
    const orders = await Order.find({
      storeId: { $in: storeIds },
      shopifyId: { $in: orderIds },
    })
      .select("shopifyId storeId refunded amountsBase.refunded")
      .lean();
    for (const o of orders) {
      const refundBase =
        o.amountsBase?.refunded != null
          ? num(o.amountsBase.refunded)
          : num(o.refunded);
      refundByOrder.set(`${String(o.storeId)}:${String(o.shopifyId)}`, refundBase);
    }
  }

  const tz = storeTz ?? DEFAULT_STORE_TIMEZONE;
  let total = 0;
  for (const d of disputes) {
    if (!disputeCountsAsCost(d.status)) continue;
    const amountBase = await disputeAmountInBase(
      num(d.amount),
      d.currency,
      d.initiatedAt,
      baseCurrency,
      tz,
    );
    const refundKey = d.orderShopifyId
      ? `${String(d.storeId)}:${d.orderShopifyId}`
      : "";
    const effective = effectiveChargebackAmount(
      amountBase,
      refundKey ? (refundByOrder.get(refundKey) ?? 0) : 0,
    );
    if (effective <= 0.009) continue;
    total += effective;
    const sid = String(d.storeId);
    byStore.set(sid, (byStore.get(sid) ?? 0) + effective);
  }
  return { byStore, total };
}

/** Soma chargebacks (custo) por loja no período — exclui WON e reembolsos já na order. */
export async function sumChargebacksByStore(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz?: string | null,
  baseCurrency?: string | null,
): Promise<Map<string, number>> {
  if (!storeIds.length) return new Map();
  const currency = await resolveBaseCurrency(storeIds, baseCurrency);
  const disputes = await Dispute.find({
    storeId: { $in: storeIds },
    ...initiatedAtMatch(slice, storeTz),
  })
    .select("storeId amount currency status orderShopifyId initiatedAt")
    .lean();
  const { byStore } = await netChargebacksFromDisputes(
    disputes,
    storeIds,
    currency,
    storeTz,
  );
  return byStore;
}

/** Soma chargebacks de uma loja num dia/período. */
export async function sumChargebacksForStoreDay(
  storeId: Types.ObjectId,
  slice: DateSlice,
  storeTz: string,
  baseCurrency?: string | null,
): Promise<number> {
  const map = await sumChargebacksByStore(
    [storeId],
    slice,
    storeTz,
    baseCurrency,
  );
  return map.get(String(storeId)) ?? 0;
}

/** Chargebacks por dia civil (fuso da loja) no período. */
export async function sumChargebacksByDayKey(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz: string,
  baseCurrency?: string | null,
): Promise<Map<string, number>> {
  const byDay = new Map<string, number>();
  if (!storeIds.length) return byDay;
  const currency = await resolveBaseCurrency(storeIds, baseCurrency);

  const disputes = await Dispute.find({
    storeId: { $in: storeIds },
    ...initiatedAtMatch(slice, storeTz),
  })
    .select("storeId amount currency status orderShopifyId initiatedAt")
    .lean();

  const orderIds = [
    ...new Set(
      disputes
        .map((d) => d.orderShopifyId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const refundByOrder = new Map<string, number>();
  if (orderIds.length) {
    const orders = await Order.find({
      storeId: { $in: storeIds },
      shopifyId: { $in: orderIds },
    })
      .select("shopifyId storeId refunded amountsBase.refunded")
      .lean();
    for (const o of orders) {
      const refundBase =
        o.amountsBase?.refunded != null
          ? num(o.amountsBase.refunded)
          : num(o.refunded);
      refundByOrder.set(`${String(o.storeId)}:${String(o.shopifyId)}`, refundBase);
    }
  }

  for (const d of disputes) {
    if (!disputeCountsAsCost(d.status)) continue;
    const amountBase = await disputeAmountInBase(
      num(d.amount),
      d.currency,
      d.initiatedAt,
      currency,
      storeTz,
    );
    const refundKey = d.orderShopifyId
      ? `${String(d.storeId)}:${d.orderShopifyId}`
      : "";
    const effective = effectiveChargebackAmount(
      amountBase,
      refundKey ? (refundByOrder.get(refundKey) ?? 0) : 0,
    );
    if (effective <= 0.009) continue;
    const dayKey = dateKeyInTimezone(new Date(d.initiatedAt), storeTz);
    byDay.set(dayKey, (byDay.get(dayKey) ?? 0) + effective);
  }
  return byDay;
}

type WonDisputeLean = {
  storeId: Types.ObjectId;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  finalizedAt?: Date | null;
};

const WON_STATUS_FILTER = { status: { $regex: /^won$/i } };

async function loadWonDisputes(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz?: string | null,
): Promise<WonDisputeLean[]> {
  if (!storeIds.length) return [];
  return Dispute.find({
    storeId: { $in: storeIds },
    ...WON_STATUS_FILTER,
    finalizedAt: { $ne: null },
    ...finalizedAtMatch(slice, storeTz),
  })
    .select("storeId amount currency status finalizedAt")
    .lean();
}

/** REV de chargebacks ganhos, no dia em que foram ganhos. Vale para todo o histórico. */
export async function sumWonChargebackRevenueByDay(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz?: string | null,
  baseCurrency?: string | null,
): Promise<Map<string, number>> {
  const byDay = new Map<string, number>();
  const disputes = await loadWonDisputes(storeIds, slice, storeTz);
  if (!disputes.length) return byDay;
  const currency = await resolveBaseCurrency(storeIds, baseCurrency);
  const tz = storeTz?.trim() ? storeTz : "UTC";
  for (const d of disputes) {
    const dateKey = wonChargebackRevenueDateKey(d.status, d.finalizedAt, tz);
    if (!dateKey || !d.finalizedAt) continue;
    const amount = await disputeAmountInBase(
      num(d.amount),
      d.currency,
      d.finalizedAt,
      currency,
      tz,
    );
    if (amount <= 0.009) continue;
    byDay.set(dateKey, (byDay.get(dateKey) ?? 0) + amount);
  }
  return byDay;
}

/** REV de chargebacks ganhos por loja, no período do dia em que foram ganhos. */
export async function sumWonChargebackRevenueByStore(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz?: string | null,
  baseCurrency?: string | null,
): Promise<Map<string, number>> {
  const byStore = new Map<string, number>();
  const disputes = await loadWonDisputes(storeIds, slice, storeTz);
  if (!disputes.length) return byStore;
  const currency = await resolveBaseCurrency(storeIds, baseCurrency);
  const tz = storeTz?.trim() ? storeTz : "UTC";
  for (const d of disputes) {
    if (!wonChargebackRevenueDateKey(d.status, d.finalizedAt, tz) || !d.finalizedAt) {
      continue;
    }
    const amount = await disputeAmountInBase(
      num(d.amount),
      d.currency,
      d.finalizedAt,
      currency,
      tz,
    );
    if (amount <= 0.009) continue;
    const sid = String(d.storeId);
    byStore.set(sid, (byStore.get(sid) ?? 0) + amount);
  }
  return byStore;
}

/** Total de chargebacks no período. */
export async function sumChargebacksTotal(
  storeIds: Types.ObjectId[],
  slice: DateSlice,
  storeTz?: string | null,
  baseCurrency?: string | null,
): Promise<number> {
  const byStore = await sumChargebacksByStore(
    storeIds,
    slice,
    storeTz,
    baseCurrency,
  );
  let total = 0;
  for (const v of byStore.values()) total += v;
  return total;
}
