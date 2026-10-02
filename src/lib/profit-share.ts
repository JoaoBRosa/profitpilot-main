/** Percent of a store’s net profit that counts in the final P&L. 100 = all of it. */
export const DEFAULT_PROFIT_SHARE_PERCENT = 100;

export function normalizeProfitSharePercent(value: unknown): number {
  if (value == null || value === "") return DEFAULT_PROFIT_SHARE_PERCENT;
  const n =
    typeof value === "number"
      ? value
      : Number(String(value).trim().replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(n)) return DEFAULT_PROFIT_SHARE_PERCENT;
  return Math.min(100, Math.max(0, n));
}

/**
 * Slice of store net profit that belongs in the workspace P&L.
 * Costs stay at 100%. Partners only share *positive* profit — a loss is yours.
 */
export function applyProfitShare(netProfit: number, percent: unknown): number {
  if (!Number.isFinite(netProfit)) return 0;
  if (netProfit <= 0) return netProfit;
  return netProfit * (normalizeProfitSharePercent(percent) / 100);
}

/** Partner’s cut of positive profit. Zero on a loss (you take all the costs). */
export function partnerProfitShare(netProfit: number, percent: unknown): number {
  if (!Number.isFinite(netProfit) || netProfit <= 0) return 0;
  return netProfit - applyProfitShare(netProfit, percent);
}

export function hasCustomProfitShare(percent: unknown): boolean {
  return normalizeProfitSharePercent(percent) !== DEFAULT_PROFIT_SHARE_PERCENT;
}

export function formatProfitSharePercent(percent: unknown): string {
  return String(normalizeProfitSharePercent(percent)).replace(".", ",");
}
