import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calcNetProfit } from "../src/lib/profit.ts";

/** Espelha calcDailyProfit em metrics.ts */
function calcDailyProfit(
  a: {
    revenue: number;
    cogs: number;
    shipping: number;
    fees: number;
    refunds?: number;
  },
  adSpend = 0,
) {
  return calcNetProfit(a, adSpend);
}

describe("calcDailyProfit", () => {
  it("subtrai reembolsos emitidos no dia ao lucro", () => {
    const profit = calcDailyProfit(
      {
        revenue: 200,
        cogs: 40,
        shipping: 10,
        fees: 5,
        refunds: 50,
      },
      30,
    );
    assert.equal(profit, 75);
  });

  it("dia só com reembolso fica com lucro negativo", () => {
    const profit = calcDailyProfit({
      revenue: 0,
      cogs: 0,
      shipping: 0,
      fees: 0,
      refunds: 30,
    });
    assert.equal(profit, -30);
  });

  it("venda num dia e reembolso noutro: o lucro cai no dia da emissão", () => {
    const saleDay = calcDailyProfit({
      revenue: 100,
      cogs: 30,
      shipping: 0,
      fees: 0,
      refunds: 0,
    });
    const refundDay = calcDailyProfit({
      revenue: 0,
      cogs: 0,
      shipping: 0,
      fees: 0,
      refunds: 40,
    });
    assert.equal(saleDay, 70);
    assert.equal(refundDay, -40);
    assert.equal(saleDay + refundDay, 30);
  });
});
