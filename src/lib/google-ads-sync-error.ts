/** Texto antigo que pedia Admin — Standard chega para ler gasto. */
export const STALE_GOOGLE_ADS_ADMIN_ADVICE =
  "muda o acesso de Standard para Admin";

export function rewriteStaleGoogleAdsSyncError(
  message: string | null | undefined,
): string | null {
  if (!message) return null;
  if (!message.includes(STALE_GOOGLE_ADS_ADMIN_ADVICE)) return message;
  return (
    "The API refused Search on this account. Standard in Users is enough — don’t switch to Admin. " +
    "If Search says ACTION_NOT_PERMITTED / test accounts, request Explorer in the Google Ads API Center. " +
    "Click Diagnose API for the current status."
  );
}

/** O sync de campanhas não pode apagar um diagnóstico completo com a frase curta. */
export function preferGoogleAdsDiagnosis(
  existing: string | null | undefined,
  incoming: string,
): string {
  const next = rewriteStaleGoogleAdsSyncError(incoming) ?? incoming;
  const prev = existing ?? "";
  const isDiagnosis = (s: string) =>
    s.startsWith("Google Ads diagnosis") || s.startsWith("Diagnóstico Google Ads");
  if (isDiagnosis(prev) && !isDiagnosis(next)) {
    return prev;
  }
  return next;
}
