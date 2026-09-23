/** Catálogo de métricas do painel — ids estáveis para preferências do user. */

export type MetricCategory =
  | "lucro"
  | "vendas"
  | "custos"
  | "ads"
  | "funil";

export type MetricDefinition = {
  id: string;
  label: string;
  category: MetricCategory;
  description: string;
};

export const METRIC_CATEGORY_LABEL: Record<MetricCategory, string> = {
  lucro: "Profit & margin",
  vendas: "Vendas",
  custos: "Costs",
  ads: "Ads",
  funil: "Shopify funnel",
};

export const METRIC_CATALOG: MetricDefinition[] = [
  {
    id: "revenue",
    label: "Revenue",
    category: "vendas",
    description: "Net sales in the period",
  },
  {
    id: "net_profit",
    label: "Net Profit",
    category: "lucro",
    description: "Real profit after all costs",
  },
  {
    id: "total_costs",
    label: "Total costs",
    category: "custos",
    description: "Product + shipping + fees + ads + expenses",
  },
  {
    id: "margin_pct",
    label: "Margin %",
    category: "lucro",
    description: "Net margin on revenue",
  },
  {
    id: "contribution_margin",
    label: "Contrib. margin %",
    category: "lucro",
    description: "Margin before ad spend",
  },
  {
    id: "roas",
    label: "ROAS",
    category: "ads",
    description: "Revenue / ad spend",
  },
  {
    id: "ber",
    label: "BER",
    category: "ads",
    description: "Minimum break-even ROAS",
  },
  {
    id: "mer",
    label: "MER",
    category: "ads",
    description: "Marketing Efficiency Ratio",
  },
  {
    id: "poas",
    label: "POAS",
    category: "ads",
    description: "Profit / ad spend",
  },
  {
    id: "ad_spend",
    label: "Ad Spend",
    category: "ads",
    description: "Ad spend",
  },
  {
    id: "cogs",
    label: "COGS",
    category: "custos",
    description: "Cost of goods sold",
  },
  {
    id: "shipping",
    label: "Shipping",
    category: "custos",
    description: "Shipping costs",
  },
  {
    id: "fees",
    label: "Fees",
    category: "custos",
    description: "Payment fees",
  },
  {
    id: "refunds",
    label: "Refunds",
    category: "vendas",
    description: "Refunds (informational)",
  },
  {
    id: "orders",
    label: "Orders",
    category: "vendas",
    description: "Number of orders",
  },
  {
    id: "aov",
    label: "AOV",
    category: "vendas",
    description: "Average order value",
  },
  {
    id: "cpc",
    label: "CPC",
    category: "ads",
    description: "Cost per click (linked ad accounts)",
  },
  {
    id: "ctr_pct",
    label: "CTR %",
    category: "ads",
    description: "Campaign click-through rate",
  },
  {
    id: "cpm",
    label: "CPM",
    category: "ads",
    description: "Cost per thousand impressions",
  },
  {
    id: "operating_expenses",
    label: "Expenses",
    category: "custos",
    description: "Fixed expenses and subscriptions in the period",
  },
  {
    id: "sessions",
    label: "Sessions",
    category: "funil",
    description: "Shopify sessions in the configured country",
  },
  {
    id: "atc_pct",
    label: "ATC %",
    category: "funil",
    description: "Add to cart rate",
  },
  {
    id: "checkout_pct",
    label: "Checkout %",
    category: "funil",
    description: "Reached checkout rate",
  },
  {
    id: "cvr_pct",
    label: "CVR %",
    category: "funil",
    description: "Conversion rate",
  },
];

const LABEL_TO_ID = new Map(METRIC_CATALOG.map((m) => [m.label, m.id]));
const ID_TO_METRIC = new Map(METRIC_CATALOG.map((m) => [m.id, m]));

export const ALL_METRIC_IDS = METRIC_CATALOG.map((m) => m.id);

export type MetricPanelPresetId =
  | "completo"
  | "dropshipping"
  | "lucro"
  | "funil"
  | "ads";

export type MetricPanelPreset = {
  id: MetricPanelPresetId;
  name: string;
  description: string;
  metricIds: string[];
};

export const METRIC_PANEL_PRESETS: MetricPanelPreset[] = [
  {
    id: "completo",
    name: "Completo",
    description: "All available metrics",
    metricIds: [...ALL_METRIC_IDS],
  },
  {
    id: "dropshipping",
    name: "Dropshipping",
    description: "Profit, ROAS, BER and essential costs",
    metricIds: [
      "revenue",
      "net_profit",
      "margin_pct",
      "roas",
      "ber",
      "poas",
      "ad_spend",
      "cogs",
      "contribution_margin",
      "orders",
      "aov",
    ],
  },
  {
    id: "lucro",
    name: "Profit & margin",
    description: "Focus on what’s left after costs",
    metricIds: [
      "net_profit",
      "margin_pct",
      "contribution_margin",
      "revenue",
      "cogs",
      "shipping",
      "fees",
      "refunds",
      "ad_spend",
    ],
  },
  {
    id: "funil",
    name: "Funnel & conversion",
    description: "Shopify sessions and conversion rates",
    metricIds: [
      "net_profit",
      "revenue",
      "orders",
      "sessions",
      "atc_pct",
      "checkout_pct",
      "cvr_pct",
      "aov",
    ],
  },
  {
    id: "ads",
    name: "Ads & escala",
    description: "Ad efficiency and scale",
    metricIds: [
      "net_profit",
      "roas",
      "ber",
      "mer",
      "poas",
      "ad_spend",
      "revenue",
      "margin_pct",
    ],
  },
];

export type MetricPanelPreferences = {
  presetId: MetricPanelPresetId | "custom";
  /** Metrics visíveis, por ordem de exibição no painel. */
  orderedIds: string[];
};

export const DEFAULT_METRIC_PANEL: MetricPanelPreferences = {
  presetId: "dropshipping",
  orderedIds: METRIC_PANEL_PRESETS.find((p) => p.id === "dropshipping")!
    .metricIds,
};

/** @deprecated usar orderedIds */
export type LegacyMetricPanelPreferences = MetricPanelPreferences & {
  visibleIds?: string[];
};

export function metricIdFromLabel(label: string): string {
  return LABEL_TO_ID.get(label) ?? label.toLowerCase().replace(/\s+/g, "_");
}

export function metricDefinition(id: string): MetricDefinition | undefined {
  return ID_TO_METRIC.get(id);
}

export function normalizeMetricPanelPreferences(
  raw: Partial<LegacyMetricPanelPreferences> | null | undefined,
): MetricPanelPreferences {
  const orderedSource = raw?.orderedIds ?? raw?.visibleIds;
  if (!orderedSource?.length) return { ...DEFAULT_METRIC_PANEL };

  const seen = new Set<string>();
  const orderedIds: string[] = [];
  for (const id of orderedSource) {
    if (!ID_TO_METRIC.has(id) || seen.has(id)) continue;
    seen.add(id);
    orderedIds.push(id);
  }
  if (!orderedIds.length) return { ...DEFAULT_METRIC_PANEL };

  const presetId =
    raw?.presetId &&
    (raw.presetId === "custom" ||
      METRIC_PANEL_PRESETS.some((p) => p.id === raw.presetId))
      ? raw.presetId
      : "custom";

  return { presetId, orderedIds };
}

export function preferencesMatchPreset(
  prefs: MetricPanelPreferences,
): MetricPanelPresetId | "custom" {
  const sorted = [...prefs.orderedIds].sort().join(",");
  for (const preset of METRIC_PANEL_PRESETS) {
    if ([...preset.metricIds].sort().join(",") === sorted) {
      return preset.id;
    }
  }
  return "custom";
}

/** Junta KPIs principais e extendidos sem duplicar (principais têm prioridade). */
export function combineKpisForPanel<T extends { label: string }>(
  primary: T[],
  extended: T[] = [],
): T[] {
  const byId = new Map<string, T>();
  for (const k of primary) {
    byId.set(metricIdFromLabel(k.label), k);
  }
  for (const k of extended) {
    const id = metricIdFromLabel(k.label);
    if (!byId.has(id)) byId.set(id, k);
  }
  return Array.from(byId.values());
}

/** Ordena KPIs conforme o painel. Com `strict`, só devolve métricas seleccionadas. */
export function orderKpisForPanel<T extends { label: string }>(
  kpis: T[],
  orderedIds: string[],
  options?: { strict?: boolean },
): T[] {
  const byId = new Map(kpis.map((k) => [metricIdFromLabel(k.label), k]));
  const result: T[] = [];
  const used = new Set<string>();
  for (const id of orderedIds) {
    const k = byId.get(id);
    if (k) {
      result.push(k);
      used.add(id);
    }
  }
  if (!options?.strict) {
    for (const k of kpis) {
      const id = metricIdFromLabel(k.label);
      if (!used.has(id)) result.push(k);
    }
  }
  return result;
}

export function moveMetricInOrder(
  orderedIds: string[],
  metricId: string,
  direction: "up" | "down",
): string[] {
  const idx = orderedIds.indexOf(metricId);
  if (idx < 0) return orderedIds;
  const next = [...orderedIds];
  const swap = direction === "up" ? idx - 1 : idx + 1;
  if (swap < 0 || swap >= next.length) return orderedIds;
  [next[idx], next[swap]] = [next[swap]!, next[idx]!];
  return next;
}

export function storageKeyForMetricPanel(workspaceId: string): string {
  return `pp-metric-panel:${workspaceId}`;
}
