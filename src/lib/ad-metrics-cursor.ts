import { addDays, formatDateInput, parseDateInput } from "@/lib/period";

export type AdMetricsCursor = {
  /** Último dia com gasto guardado (qualquer origem). */
  lastSpendDateKey: string | null;
  /** Último dia com campanhas sincronizadas (contas activas). */
  lastCampaignDateKey: string | null;
  /** Último dia com gasto e campanhas completos. */
  lastCompleteDateKey: string | null;
};

export type ResolveIncrementalAdDateKeysInput = {
  allKeys: string[];
  today: string;
  /** Quantos dias para trás (a partir de hoje) ainda tentamos preencher. */
  maxDays: number;
  /**
   * Quantos dias passados sincronizar nesta corrida (mais hoje).
   * Sem isto, usa `maxDays` e a função Vercel acaba a meio.
   */
  batchSize?: number;
  /** Dias com gasto API/manual já fechados (não re-pedir spend). */
  completeSpendDays: Set<string>;
  /** Dias com campanhas já fechadas (não re-pedir campanhas completas). */
  completeCampaignDays: Set<string>;
};

/**
 * Dias a sincronizar — incremental como Shopify:
 * - **Today**: sempre.
 * - **Passado**: lacunas na janela `maxDays`, **das mais antigas primeiro**,
 *   no máximo `batchSize` por corrida (o cron seguinte continua).
 */
export function resolveIncrementalAdDateKeys(
  input: ResolveIncrementalAdDateKeysInput,
): string[] {
  const {
    allKeys,
    today,
    maxDays,
    batchSize,
    completeSpendDays,
    completeCampaignDays,
  } = input;
  const lookback = Math.max(1, maxDays);
  const cap = Math.max(1, batchSize ?? lookback);

  const window = allKeys
    .filter((k) => k <= today)
    .sort()
    .slice(-lookback);

  const needPast: string[] = [];
  for (const dateKey of window) {
    if (dateKey === today) continue;
    const spendComplete = completeSpendDays.has(dateKey);
    const campaignComplete = completeCampaignDays.has(dateKey);
    if (!spendComplete || !campaignComplete) {
      needPast.push(dateKey);
    }
  }

  const out = needPast.slice(0, cap);
  if (window.includes(today) && !out.includes(today)) {
    out.push(today);
  }
  return out;
}

export function buildAdMetricsCursor(
  spendDateKeys: string[],
  campaignDateKeys: string[],
): AdMetricsCursor {
  const spendSorted = [...spendDateKeys].sort();
  const campaignSorted = [...campaignDateKeys].sort();
  const lastSpendDateKey = spendSorted.at(-1) ?? null;
  const lastCampaignDateKey = campaignSorted.at(-1) ?? null;

  const campaignSet = new Set(campaignDateKeys);
  const complete = spendSorted.filter((k) => campaignSet.has(k));
  const lastCompleteDateKey = complete.at(-1) ?? null;

  return {
    lastSpendDateKey,
    lastCampaignDateKey,
    lastCompleteDateKey,
  };
}

/** Dia seguinte a uma chave YYYY-MM-DD (para logs / janela incremental). */
export function dayAfterDateKey(dateKey: string): string | null {
  const d = parseDateInput(dateKey);
  if (!d) return null;
  return formatDateInput(addDays(d, 1));
}

import { CAMPAIGN_TEST_PHASE_DAYS } from "@/lib/campaign-decision";

/**
 * Google atribui conversões com atraso — re-sincronizar campanhas dos últimos N dias
 * (só conversões/ROAS; o gasto fechado não volta à API).
 * Alinhado com a 1.ª janela de kill (7 dias): refresca antes da decisão de matar.
 */
export const GOOGLE_CONVERSION_REFRESH_DAYS = CAMPAIGN_TEST_PHASE_DAYS;

export function googleConversionRefreshDateKeys(
  allKeys: string[],
  today: string,
  days = GOOGLE_CONVERSION_REFRESH_DAYS,
): string[] {
  const eligible = allKeys.filter((k) => k <= today).sort();
  return eligible.slice(-Math.max(1, days));
}

/** Gasto API só precisa de sync se for hoje ou dia passado ainda não fechado. */
export function needsAdSpendSyncForDay(
  dateKey: string,
  today: string,
  spendClosed: boolean,
): boolean {
  if (dateKey === today) return true;
  return !spendClosed;
}
