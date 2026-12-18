import {
  EU_CUSTOMS_FEE_EFFECTIVE_FROM,
  EU_CUSTOMS_FEE_PER_ORDER_EUR,
} from "@/lib/eu-category-fees-types";
import { formatCogsScheduleRangeLabel } from "@/lib/cogs-schedule";

/** Dated Win-Win / EU customs fee per paid order. */
export type EuFeeScheduleEntry = {
  effectiveFromKey: string;
  feePerOrderEur: number;
};

/** Default after the supplier fee change: €5 from 1 Nov 2026 onwards. */
export const EU_CUSTOMS_FEE_NOV_2026_FROM = "2026-11-01";
export const EU_CUSTOMS_FEE_NOV_2026_EUR = 5;

export function defaultEuFeeSchedule(): EuFeeScheduleEntry[] {
  return [
    {
      effectiveFromKey: EU_CUSTOMS_FEE_EFFECTIVE_FROM,
      feePerOrderEur: EU_CUSTOMS_FEE_PER_ORDER_EUR,
    },
    {
      effectiveFromKey: EU_CUSTOMS_FEE_NOV_2026_FROM,
      feePerOrderEur: EU_CUSTOMS_FEE_NOV_2026_EUR,
    },
  ];
}

export function sortEuFeeSchedule(
  schedule: EuFeeScheduleEntry[],
): EuFeeScheduleEntry[] {
  return [...schedule].sort((a, b) =>
    a.effectiveFromKey.localeCompare(b.effectiveFromKey),
  );
}

export function isValidEuFeeAmount(
  value: number | null | undefined,
): value is number {
  return value != null && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function normalizeEuFeeScheduleEntry(
  raw: Partial<EuFeeScheduleEntry> | null | undefined,
): EuFeeScheduleEntry | null {
  const amount = Number(raw?.feePerOrderEur);
  const key = String(raw?.effectiveFromKey ?? "").trim();
  if (!isValidEuFeeAmount(amount)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  return { effectiveFromKey: key, feePerOrderEur: amount };
}

/**
 * Existing stores with no saved fee calendar keep €3 until 31 Oct 2026
 * and €5 from 1 Nov 2026. Saving a calendar does not delete orders.
 */
export function ensureEuFeeSchedule(
  schedule: EuFeeScheduleEntry[] | undefined | null,
): EuFeeScheduleEntry[] {
  const sorted = sortEuFeeSchedule(
    (schedule ?? [])
      .map((e) => normalizeEuFeeScheduleEntry(e))
      .filter((e): e is EuFeeScheduleEntry => e != null),
  );
  return sorted.length > 0 ? sorted : defaultEuFeeSchedule();
}

export function resolveEuFeeEurForDateKey(
  schedule: EuFeeScheduleEntry[] | undefined | null,
  dateKey: string,
): number {
  const entries = ensureEuFeeSchedule(schedule);
  let chosen = entries[0]!;
  for (const e of entries) {
    if (dateKey >= e.effectiveFromKey) chosen = e;
    else break;
  }
  return chosen.feePerOrderEur;
}

export function latestEuFeeScheduleEntry(
  schedule: EuFeeScheduleEntry[] | undefined | null,
): EuFeeScheduleEntry {
  const sorted = ensureEuFeeSchedule(schedule);
  return sorted[sorted.length - 1]!;
}

export type EuFeeScheduleEntryView = {
  effectiveFromKey: string;
  rangeLabel: string;
  feePerOrderEur: number;
  label: string;
  isLatest: boolean;
};

export function buildEuFeeScheduleViews(
  schedule: EuFeeScheduleEntry[],
): EuFeeScheduleEntryView[] {
  const sorted = sortEuFeeSchedule(schedule);
  const latestKey = sorted[sorted.length - 1]?.effectiveFromKey;
  return sorted.map((e, i) => ({
    effectiveFromKey: e.effectiveFromKey,
    rangeLabel: formatCogsScheduleRangeLabel(
      e.effectiveFromKey,
      sorted[i + 1]?.effectiveFromKey ?? null,
    ),
    feePerOrderEur: e.feePerOrderEur,
    label: `${String(e.feePerOrderEur).replace(".", ",")} € / order`,
    isLatest: e.effectiveFromKey === latestKey,
  }));
}
