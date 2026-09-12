/** Modos de COGS configurados no setup da loja. */
export const COGS_MODES = ["shopify", "variant", "order", "day", "percent"] as const;
export type CogsMode = (typeof COGS_MODES)[number];

/** Moedas aceites na entrada manual de COGS. */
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
 * Taxa alfandegária UE automática (Win-Win, 3 €/encomenda).
 * Aplica-se no COGS Shopify e no modo percentagem — sempre como linha
 * própria no P&L, nunca misturada na % da receita.
 */
export function appliesAutoEuCustomsFees(
  mode: CogsMode | null | undefined,
): boolean {
  const m = mode ?? defaultCogsMode();
  return m === "shopify" || m === "percent";
}

/** COGS já gravado na encomenda (`amountsBase.cogs` / `cogs`). */
export function usesStoredOrderCogs(
  mode: CogsMode | null | undefined,
): boolean {
  const m = mode ?? defaultCogsMode();
  return m === "shopify" || m === "variant" || m === "percent";
}

/**
 * Com 2+ países de sessões e encomenda noutro país (forceDay),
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

/** Assimilação automática de COGS nas encomendas após sync. */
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
  shopify: "Automático (Shopify)",
  variant: "Por variante (manual)",
  order: "Por encomenda",
  day: "Por dia",
  percent: "Percentagem da receita",
};
