import "server-only";

export type AdBackgroundSyncResult = {
  stores: number;
  intradaySynced: number;
  intradayThrottled: number;
  backfillDays: number;
  skippedOverlap: boolean;
};

/**
 * O gasto em ads é manual. A API Google Ads deixou de correr no cron
 * para não preencher (nem sobrescrever) o que se mete à mão.
 */
export async function runDueAdSyncs(): Promise<AdBackgroundSyncResult> {
  return {
    stores: 0,
    intradaySynced: 0,
    intradayThrottled: 0,
    backfillDays: 0,
    skippedOverlap: false,
  };
}
