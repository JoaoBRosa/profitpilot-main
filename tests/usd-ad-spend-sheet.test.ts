import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dailySheetDisplayCurrency,
  pnlAdSpendFromEntry,
  sheetDaysForStoreName,
  storeUsesUsdRevenue,
  totalUsdFromDay,
  totalUsdFromDays,
  usdInputFromEntry,
} from "../src/lib/usd-ad-spend-sheet.ts";

describe("usd ad spend sheet", () => {
  it("carrega os 6 dias Google da Atelier Lorrain", () => {
    const days = sheetDaysForStoreName("FR Atelier Lorrain");
    assert.equal(days.length, 6);
    assert.equal(totalUsdFromDay(days[0]!), 45.69);
    assert.equal(days[0]!.dateKey, "2026-09-16");
    assert.equal(days[5]!.googleUsd, 24.03);
    assert.equal(totalUsdFromDays(days), 175.44);
  });

  it("não atribui a folha a outras lojas", () => {
    assert.deepEqual(sheetDaysForStoreName("Louise Mael"), []);
    assert.deepEqual(sheetDaysForStoreName("Anna Charleston"), []);
  });

  it("Anna Charleston fica em USD; as outras em EUR", () => {
    assert.equal(storeUsesUsdRevenue("USD", "Anna Charleston"), true);
    assert.equal(storeUsesUsdRevenue("EUR", "Anna Charleston"), true);
    assert.equal(storeUsesUsdRevenue("EUR", "Atelier Lorrain"), false);
    assert.equal(
      dailySheetDisplayCurrency("EUR", "Atelier Lorrain", "EUR"),
      "EUR",
    );
    assert.equal(
      dailySheetDisplayCurrency("USD", "Anna Charleston", "EUR"),
      "USD",
    );
  });

  it("P&L usa USD original na Anna Charleston e EUR convertido nas outras", () => {
    const entry = {
      amount: 38.91,
      extraFee: 0,
      inputAmount: 45.69,
      inputCurrency: "USD",
    };
    assert.equal(pnlAdSpendFromEntry(entry, "USD"), 45.69);
    assert.equal(pnlAdSpendFromEntry(entry, "EUR"), 38.91);
    assert.equal(usdInputFromEntry(entry), 45.69);
    assert.equal(usdInputFromEntry(null), null);
  });
});
