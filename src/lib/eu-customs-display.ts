/** Linha de P&L da taxa Win-Win — fora do COGS % / custo de produto. */
export const EU_CUSTOMS_FEE_PNL_LABEL = "Taxa UE (3 €/encomenda)";

/** COGS de produto sem a taxa UE (esta última é linha própria). */
export function productCogsExcludingEuFee(
  cogsIncludingEuFee: number,
  euCustomsFee = 0,
): number {
  const fee = Number.isFinite(euCustomsFee) ? Math.max(0, euCustomsFee) : 0;
  const cogs = Number.isFinite(cogsIncludingEuFee) ? cogsIncludingEuFee : 0;
  return Math.round((cogs - fee) * 100) / 100;
}
