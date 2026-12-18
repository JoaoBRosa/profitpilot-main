/** Modos de COGS configurados no setup da loja. */
export const COGS_MODES = ["shopify", "variant", "order", "day", "percent"] as const;
export type CogsMode = (typeof COGS_MODES)[number];

/** Currencys aceites na entrada manual de COGS. */
export const COGS_INPUT_CURRENCIES = ["EUR", "USD"] as const;
export type CogsInputCurrency = (typeof COGS_INPUT_CURRENCIES)[number];

export function isCogsMode(v: string): v is CogsMode {
  return (COGS_MODES as readonly string[]).includes(v);
}

export function isCogsInputCurrency(v: string): v is CogsInputCurrency {
  return (COGS_INPUT_CURRENCIES as readonly string[]).includes(v);
}

export function defaultCogsMode(): CogsMode {
  return "shopify";
}

export function defaultCogsInputCurrency(): CogsInputCurrency {
  return "EUR";
}

/** Top produtos por unidades vendidas (em vez de lucro). */
export function ranksProductsByUnits(mode: CogsMode | null | undefined): boolean {
  return mode === "order" || mode === "day" || mode === "percent";
}

/** Só o modo `shopify` importa custos de variante da Shopify no sync. */
export function syncsShopifyProductCosts(
  mode: CogsMode | null | undefined,
): boolean {
  return (mode ?? defaultCogsMode()) === "shopify";
}

/**
 * Taxa alfandegária UE automática (Win-Win; amount is dated per store).
 * Own P&L line on EU-destination orders. Not mixed into COGS % unless the
 * store’s percent already includes that fee.
 * Skipped in by-day COGS (the daily total is entered as a lump sum).
 */
export function appliesAutoEuCustomsFees(
  mode: CogsMode | null | undefined,
  opts?: {
    cogsPercentIncludesEuFee?: boolean | null;
    /** When a dated schedule exists, apply the fee if any period still adds it. */
    cogsScheduleAppliesEuFee?: boolean | null;
  },
): boolean {
  const m = mode ?? defaultCogsMode();
  if (m === "day") return false;
  if (m === "percent") {
    if (opts?.cogsScheduleAppliesEuFee != null) {
      return Boolean(opts.cogsScheduleAppliesEuFee);
    }
    if (opts?.cogsPercentIncludesEuFee) return false;
  }
  return true;
}

/** COGS já gravado na order (`amountsBase.cogs` / `cogs`). */
export function usesStoredOrderCogs(
  mode: CogsMode | null | undefined,
): boolean {
  const m = mode ?? defaultCogsMode();
  return m === "shopify" || m === "variant" || m === "percent";
}

/**
 * Com 2+ países de sessões e order noutro país (forceDay),
 * o COGS automático deixa de servir — forçar modo `day`.
 * Sem forceDay, manter o modo actual (automático continua até haver essa order).
 */
export function cogsModeForSessionCountries(
  countries: string[],
  current?: CogsMode | null,
  opts?: { forceDay?: boolean },
): CogsMode {
  if (current === "percent") return "percent";
  if (opts?.forceDay && countries.length > 1) return "day";
  return current ?? defaultCogsMode();
}

/** Modo efectivo num dia civil (híbrido multi-país / cogsDayFromKey). */
export function effectiveCogsModeForDateKey(
  storeMode: CogsMode | null | undefined,
  dateKey: string,
  cogsDayFromKey?: string | null,
  priorMode?: CogsMode | null,
): CogsMode {
  const mode = storeMode ?? defaultCogsMode();
  if (mode !== "day" || !cogsDayFromKey) return mode;
  if (dateKey < cogsDayFromKey) {
    return priorMode && isCogsMode(priorMode) ? priorMode : "shopify";
  }
  return "day";
}

/** Assimilação automática de COGS nas orders após sync. */
export function assimilatesCogsOnSync(
  mode: CogsMode | null | undefined,
): boolean {
  const m = mode ?? defaultCogsMode();
  return m === "shopify" || m === "variant";
}

/** Avisos e listagens «produto sem COGS» — só modos Shopify ou variante manual. */
export function tracksVariantCogs(
  mode: CogsMode | null | undefined,
): boolean {
  const m = mode ?? defaultCogsMode();
  return m === "shopify" || m === "variant";
}

export const COGS_MODE_LABELS: Record<CogsMode, string> = {
  shopify: "Automatic (Shopify)",
  variant: "By variant (manual)",
  order: "By order",
  day: "By day",
  percent: "Percent of revenue",
};
