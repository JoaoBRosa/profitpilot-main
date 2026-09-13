/** Texto antigo que pedia Admin — Standard chega para ler gasto. */
export const STALE_GOOGLE_ADS_ADMIN_ADVICE =
  "muda o acesso de Standard para Admin";

export function rewriteStaleGoogleAdsSyncError(
  message: string | null | undefined,
): string | null {
  if (!message) return null;
  if (!message.includes(STALE_GOOGLE_ADS_ADMIN_ADVICE)) return message;
  return (
    "A API recusou o Search desta conta. Standard em Users chega — não mudes para Admin. " +
    "Se o Search disser ACTION_NOT_PERMITTED / contas de teste, pede Explorer no Google Ads API Center. " +
    "Clica Diagnosticar API para o estado actual."
  );
}

/** O sync de campanhas não pode apagar um diagnóstico completo com a frase curta. */
export function preferGoogleAdsDiagnosis(
  existing: string | null | undefined,
  incoming: string,
): string {
  const next = rewriteStaleGoogleAdsSyncError(incoming) ?? incoming;
  const prev = existing ?? "";
  if (
    prev.startsWith("Diagnóstico Google Ads") &&
    !next.startsWith("Diagnóstico Google Ads")
  ) {
    return prev;
  }
  return next;
}
