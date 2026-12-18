import { isValidCogsPercent } from "@/lib/cogs-percent";

/** Dated COGS % + whether that % already includes the €3 EU fee. */
export type CogsScheduleEntry = {
  /** Civil day YYYY-MM-DD (store timezone) from which this structure applies. */
  effectiveFromKey: string;
  cogsPercent: number;
  cogsPercentIncludesEuFee: boolean;
};

export function sortCogsSchedule(
  schedule: CogsScheduleEntry[],
): CogsScheduleEntry[] {
  return [...schedule].sort((a, b) =>
    a.effectiveFromKey.localeCompare(b.effectiveFromKey),
  );
}

export function normalizeCogsScheduleEntry(
  raw: Partial<CogsScheduleEntry> | null | undefined,
  fallbackFromKey: string,
): CogsScheduleEntry | null {
  const percent = Number(raw?.cogsPercent);
  if (!isValidCogsPercent(percent)) return null;
  const key = String(raw?.effectiveFromKey ?? "").trim() || fallbackFromKey;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  return {
    effectiveFromKey: key,
    cogsPercent: percent,
    cogsPercentIncludesEuFee: Boolean(raw?.cogsPercentIncludesEuFee),
  };
}

/**
 * Seed a schedule from the current store fields so existing stores keep
 * their recorded COGS % and EU-fee toggle. Does not rewrite orders.
 */
export function ensureCogsSchedule(
  schedule: CogsScheduleEntry[] | undefined | null,
  fallback: {
    cogsPercent?: number | null;
    cogsPercentIncludesEuFee?: boolean | null;
  },
  floorKey: string,
): CogsScheduleEntry[] {
  const sorted = sortCogsSchedule(
    (schedule ?? [])
      .map((e) => normalizeCogsScheduleEntry(e, floorKey))
      .filter((e): e is CogsScheduleEntry => e != null),
  );
  if (sorted.length > 0) return sorted;
  const seeded = normalizeCogsScheduleEntry(
    {
      effectiveFromKey: floorKey,
      cogsPercent: fallback.cogsPercent ?? undefined,
      cogsPercentIncludesEuFee: Boolean(fallback.cogsPercentIncludesEuFee),
    },
    floorKey,
  );
  return seeded ? [seeded] : [];
}

/** Structure that applies to orders on `dateKey`. */
export function resolveCogsScheduleForDateKey(
  schedule: CogsScheduleEntry[] | undefined | null,
  fallback: {
    cogsPercent?: number | null;
    cogsPercentIncludesEuFee?: boolean | null;
  },
  dateKey: string,
  floorKey: string,
): CogsScheduleEntry | null {
  const entries = ensureCogsSchedule(schedule, fallback, floorKey);
  if (entries.length === 0) return null;
  let chosen = entries[0]!;
  for (const e of entries) {
    if (dateKey >= e.effectiveFromKey) chosen = e;
    else break;
  }
  return chosen;
}

export function latestCogsScheduleEntry(
  schedule: CogsScheduleEntry[] | undefined | null,
): CogsScheduleEntry | null {
  const sorted = sortCogsSchedule(schedule ?? []);
  return sorted.length > 0 ? sorted[sorted.length - 1]! : null;
}

/** True when any dated structure still adds the €3 EU fee on top of COGS %. */
export function cogsScheduleAppliesEuFee(
  schedule: CogsScheduleEntry[] | undefined | null,
  fallbackIncludesEuFee?: boolean | null,
): boolean {
  const entries = schedule ?? [];
  if (entries.length === 0) return !fallbackIncludesEuFee;
  return entries.some((e) => !e.cogsPercentIncludesEuFee);
}

export function cogsScheduleIncludesEuFeeOnDate(
  schedule: CogsScheduleEntry[] | undefined | null,
  fallback: {
    cogsPercent?: number | null;
    cogsPercentIncludesEuFee?: boolean | null;
  },
  dateKey: string,
  floorKey: string,
): boolean {
  const entry = resolveCogsScheduleForDateKey(
    schedule,
    fallback,
    dateKey,
    floorKey,
  );
  return Boolean(entry?.cogsPercentIncludesEuFee);
}

function formatDateKeyLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString("en-US");
}

/** Shift a YYYY-MM-DD key by whole calendar days. */
export function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatCogsScheduleRangeLabel(
  fromKey: string,
  untilKeyExclusive: string | null,
): string {
  const fromLabel = formatDateKeyLabel(fromKey);
  if (!untilKeyExclusive) return `From ${fromLabel} onwards`;
  const lastDay = shiftDateKey(untilKeyExclusive, -1);
  if (lastDay < fromKey) return `From ${fromLabel}`;
  if (lastDay === fromKey) return `On ${fromLabel}`;
  return `From ${fromLabel} to ${formatDateKeyLabel(lastDay)}`;
}

export function formatCogsScheduleLabel(entry: CogsScheduleEntry): string {
  const pct = String(entry.cogsPercent).replace(".", ",");
  return entry.cogsPercentIncludesEuFee
    ? `${pct}% · €3 EU fee included`
    : `${pct}% · €3 EU fee added on top`;
}

export type CogsScheduleEntryView = {
  effectiveFromKey: string;
  effectiveFromLabel: string;
  rangeLabel: string;
  cogsPercent: number;
  cogsPercentIncludesEuFee: boolean;
  label: string;
  isLatest: boolean;
};

export function buildCogsScheduleViews(
  schedule: CogsScheduleEntry[],
): CogsScheduleEntryView[] {
  const sorted = sortCogsSchedule(schedule);
  const latestKey = sorted[sorted.length - 1]?.effectiveFromKey;
  return sorted.map((e, i) => ({
    effectiveFromKey: e.effectiveFromKey,
    effectiveFromLabel: formatDateKeyLabel(e.effectiveFromKey),
    rangeLabel: formatCogsScheduleRangeLabel(
      e.effectiveFromKey,
      sorted[i + 1]?.effectiveFromKey ?? null,
    ),
    cogsPercent: e.cogsPercent,
    cogsPercentIncludesEuFee: e.cogsPercentIncludesEuFee,
    label: formatCogsScheduleLabel(e),
    isLatest: e.effectiveFromKey === latestKey,
  }));
}

/** Next structure start after `fromKey`, or null if this is the last period. */
export function nextCogsScheduleFromKey(
  schedule: CogsScheduleEntry[],
  fromKey: string,
): string | null {
  const sorted = sortCogsSchedule(schedule);
  const idx = sorted.findIndex((e) => e.effectiveFromKey === fromKey);
  if (idx < 0 || idx === sorted.length - 1) return null;
  return sorted[idx + 1]!.effectiveFromKey;
}
