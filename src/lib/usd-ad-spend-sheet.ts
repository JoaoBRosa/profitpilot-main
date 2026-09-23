/**
 * Ad spend copied from the per-store profit sheet.
 * Google/Meta columns are USD. Revenue is EUR everywhere except Anna Charleston (USD).
 */

export type UsdAdSpendDay = {
  dateKey: string;
  metaUsd: number;
  googleUsd: number;
};

/** Store-name needle (lowercase) → daily USD spend from the uploaded sheet. */
export const USD_AD_SPEND_SHEET: Record<string, UsdAdSpendDay[]> = {
  "atelier lorrain": [
    { dateKey: "2026-09-16", metaUsd: 0, googleUsd: 45.69 },
    { dateKey: "2026-09-17", metaUsd: 0, googleUsd: 35.11 },
    { dateKey: "2026-09-18", metaUsd: 0, googleUsd: 25.12 },
    { dateKey: "2026-09-19", metaUsd: 0, googleUsd: 23.6 },
    { dateKey: "2026-09-20", metaUsd: 0, googleUsd: 21.89 },
    { dateKey: "2026-09-21", metaUsd: 0, googleUsd: 24.03 },
  ],
};

export function normalizeStoreName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function sheetDaysForStoreName(name: string): UsdAdSpendDay[] {
  const key = normalizeStoreName(name);
  if (!key) return [];
  for (const [needle, days] of Object.entries(USD_AD_SPEND_SHEET)) {
    if (key.includes(needle) || needle.includes(key)) return days;
  }
  return [];
}

/** Anna Charleston books in USD; every other store books revenue in EUR. */
export function storeUsesUsdRevenue(
  storeCurrency?: string | null,
  storeName?: string | null,
): boolean {
  if ((storeCurrency ?? "").toUpperCase() === "USD") return true;
  const n = normalizeStoreName(storeName ?? "");
  return n.includes("anna charleston");
}

export function dailySheetDisplayCurrency(
  storeCurrency?: string | null,
  storeName?: string | null,
  workspaceBase = "EUR",
): string {
  if (storeUsesUsdRevenue(storeCurrency, storeName)) return "USD";
  const store = (storeCurrency ?? "").toUpperCase();
  if (store && store !== "USD") return store;
  return (workspaceBase || "EUR").toUpperCase();
}

/** P&L ad spend in the store's revenue currency. */
export function pnlAdSpendFromEntry(
  entry: {
    amount?: number | null;
    extraFee?: number | null;
    inputAmount?: number | null;
    inputCurrency?: string | null;
  } | null,
  displayCurrency: string,
): number | null {
  if (!entry) return null;
  if (displayCurrency.toUpperCase() === "USD") {
    const inputCur = (entry.inputCurrency ?? "").toUpperCase();
    if (inputCur === "USD" && entry.inputAmount != null) {
      return Number(entry.inputAmount);
    }
  }
  return Number(entry.amount ?? 0) + Number(entry.extraFee ?? 0);
}

export function usdInputFromEntry(entry: {
  amount?: number | null;
  extraFee?: number | null;
  inputAmount?: number | null;
  inputCurrency?: string | null;
} | null): number | null {
  if (!entry) return null;
  if ((entry.inputCurrency ?? "").toUpperCase() === "USD" && entry.inputAmount != null) {
    return Number(entry.inputAmount);
  }
  return null;
}

export function totalUsdFromDay(day: UsdAdSpendDay): number {
  return roundMoney((day.metaUsd || 0) + (day.googleUsd || 0));
}

export function totalUsdFromDays(days: UsdAdSpendDay[]): number {
  return roundMoney(days.reduce((s, d) => s + (d.metaUsd || 0) + (d.googleUsd || 0), 0));
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}
