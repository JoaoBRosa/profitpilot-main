import { dateKeyInTimezone } from "@/lib/store-timezone";

/** Shopify Payments dispute the merchant won. */
export function isWonDispute(status?: string | null): boolean {
  const s = (status ?? "").toLowerCase().replace(/-/g, "_");
  return s === "won";
}

/**
 * Store-timezone day the dispute was won.
 * Missing or invalid finalize dates are skipped so the amount is not dated to the opening day.
 */
export function wonChargebackRevenueDateKey(
  status: string | null | undefined,
  finalizedAt: Date | string | null | undefined,
  timeZone: string,
): string | null {
  if (!isWonDispute(status) || !finalizedAt) return null;
  const date = finalizedAt instanceof Date ? finalizedAt : new Date(finalizedAt);
  if (Number.isNaN(date.getTime())) return null;
  return dateKeyInTimezone(date, timeZone);
}
