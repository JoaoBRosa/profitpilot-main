/** COGS = percentagem da receita bruta (vendas do dia, antes de reembolsos). */

export function orderGrossRevenueAmount(
  netRevenue: number | null | undefined,
  refunded: number | null | undefined,
): number {
  const net = Number(netRevenue);
  const ref = Number(refunded);
  return (Number.isFinite(net) ? net : 0) + (Number.isFinite(ref) ? ref : 0);
}

export function cogsFromRevenuePercent(
  grossRevenue: number,
  percent: number,
): number {
  if (!Number.isFinite(grossRevenue) || !Number.isFinite(percent)) return 0;
  return Math.round(grossRevenue * (percent / 100) * 100) / 100;
}

export function isValidCogsPercent(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= 0 && value <= 100;
}
