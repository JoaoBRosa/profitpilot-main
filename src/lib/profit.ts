import { productCogsExcludingEuFee } from "@/lib/eu-customs-display";

/** Inputs para cálculo de lucro (REV = vendas brutas do período). */
export type ProfitInputs = {
  revenue: number;
  cogs: number;
  shipping: number;
  fees: number;
  /** Refunds emitidos no período (dia de emissão Shopify). */
  refunds?: number;
};

/** Net Profit = REV − COGS − envio − taxas − ad spend − opex − chargebacks − reembolsos + outras receitas. */
export function calcNetProfit(
  input: ProfitInputs,
  adSpend = 0,
  operatingExpenses = 0,
  chargebacks = 0,
  otherIncome = 0,
): number {
  return (
    input.revenue -
    input.cogs -
    input.shipping -
    input.fees -
    (input.refunds ?? 0) -
    adSpend -
    operatingExpenses -
    chargebacks +
    otherIncome
  );
}

export function contributionMarginPct(input: ProfitInputs): number {
  if (input.revenue <= 0) return 0;
  const cm =
    input.revenue - input.cogs - input.shipping - input.fees;
  return (cm / input.revenue) * 100;
}

/** Break-even ROAS (revenue / contribution margin). */
export function berRoas(input: ProfitInputs): number | null {
  const cm = input.revenue - input.cogs - input.shipping - input.fees;
  if (cm <= 0) return null;
  return input.revenue / cm;
}

/** POAS = lucro líquido / ad spend */
export function calcPoas(netProfit: number, adSpend: number): number | null {
  if (adSpend <= 0) return null;
  return netProfit / adSpend;
}

export function fmtPoas(v: number | null): string {
  if (v == null) return "—";
  return v.toFixed(2).replace(".", ",");
}

export function fmtBerRoas(v: number | null): string {
  if (v == null) return "—";
  return v.toFixed(2).replace(".", ",");
}

export type ProfitBreakdownInput = {
  revenue: number;
  cogs: number;
  shipping?: number;
  fees?: number;
  refunds?: number;
  /** Taxa UE já incluída em `cogs`; na descrição sai à parte. */
  euCustomsFee?: number;
};

/** Texto legível: REV − custos − ads = lucro (para tooltips e títulos). */
export function formatProfitBreakdown(
  input: ProfitBreakdownInput,
  adSpend: number,
  fmtMoney: (v: number) => string,
  opts?: {
    note?: string;
    adSpendKnown?: boolean;
    operatingExpenses?: number;
    chargebacks?: number;
    otherIncome?: number;
    /** Net profit after profit-share (what counts in the P&L). */
    ownedNetProfit?: number;
  },
): string {
  const adSpendKnown = opts?.adSpendKnown !== false;
  const adForProfit = adSpendKnown ? adSpend : 0;
  const operatingExpenses = opts?.operatingExpenses ?? 0;
  const chargebacks = opts?.chargebacks ?? 0;
  const otherIncome = opts?.otherIncome ?? 0;
  const refunds = input.refunds ?? 0;
  const euFee = input.euCustomsFee ?? 0;
  const productCogs = productCogsExcludingEuFee(input.cogs, euFee);
  const profit = calcNetProfit(
    {
      revenue: input.revenue,
      cogs: input.cogs,
      shipping: input.shipping ?? 0,
      fees: input.fees ?? 0,
      refunds,
    },
    adForProfit,
    operatingExpenses,
    chargebacks,
    otherIncome,
  );
  const parts = [`REV ${fmtMoney(input.revenue)}`, `COGS −${fmtMoney(productCogs)}`];
  if (euFee > 0) parts.push(`EU fee −${fmtMoney(euFee)}`);
  if ((input.fees ?? 0) > 0) parts.push(`fees −${fmtMoney(input.fees ?? 0)}`);
  if ((input.shipping ?? 0) > 0) {
    parts.push(`shipping −${fmtMoney(input.shipping ?? 0)}`);
  }
  if (refunds > 0) parts.push(`refunds −${fmtMoney(refunds)}`);
  if (adSpendKnown && adSpend > 0) parts.push(`ads −${fmtMoney(adSpend)}`);
  if (operatingExpenses > 0) {
    parts.push(`expenses −${fmtMoney(operatingExpenses)}`);
  }
  if (chargebacks > 0) {
    parts.push(`chargebacks −${fmtMoney(chargebacks)}`);
  }
  if (otherIncome > 0) {
    parts.push(`other income +${fmtMoney(otherIncome)}`);
  }
  let note = opts?.note;
  if (!note && !adSpendKnown) {
    note = "ad spend not filled in — profit without ads";
  }
  if (
    !note &&
    adSpendKnown &&
    input.revenue === 0 &&
    input.cogs === 0 &&
    (input.fees ?? 0) === 0 &&
    refunds > 0 &&
    adSpend === 0 &&
    operatingExpenses === 0 &&
    chargebacks === 0 &&
    otherIncome === 0
  ) {
    note = "refunds issued on this day";
  }
  if (
    !note &&
    adSpendKnown &&
    input.revenue === 0 &&
    input.cogs === 0 &&
    (input.fees ?? 0) === 0 &&
    adSpend > 0
  ) {
    note = "no sales on this day — ads only";
  }
  if (
    !note &&
    adSpendKnown &&
    input.revenue === 0 &&
    input.cogs === 0 &&
    (input.fees ?? 0) === 0 &&
    adSpend === 0 &&
    operatingExpenses > 0 &&
    otherIncome === 0
  ) {
    note = "no sales — operating expenses";
  }
  if (
    !note &&
    adSpendKnown &&
    input.revenue === 0 &&
    input.cogs === 0 &&
    (input.fees ?? 0) === 0 &&
    adSpend === 0 &&
    operatingExpenses === 0 &&
    otherIncome > 0
  ) {
    note = "no sales — other income";
  }
  if (
    !note &&
    adSpendKnown &&
    input.revenue === 0 &&
    input.cogs === 0 &&
    (input.fees ?? 0) === 0 &&
    adSpend === 0 &&
    operatingExpenses === 0 &&
    refunds === 0 &&
    otherIncome === 0
  ) {
    note = "no sales and no ads";
  }
  let ownedNote = "";
  const owned = opts?.ownedNetProfit;
  if (owned != null && Number.isFinite(owned) && Math.abs(owned - profit) > 0.005) {
    ownedNote = ` · in P&L ${fmtMoney(owned)} (profit share)`;
  }
  return `${parts.join(" · ")} = ${fmtMoney(profit)}${ownedNote}${note ? ` (${note})` : ""}`;
}
