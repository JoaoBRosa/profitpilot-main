import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcNetProfit,
  contributionMarginPct,
  berRoas,
  calcPoas,
  fmtPoas,
  fmtBerRoas,
  formatProfitBreakdown,
} from "../src/lib/profit.ts";

describe("calcNetProfit", () => {
  it("subtrai COGS, taxas e ad spend da revenue líquida", () => {
    const profit = calcNetProfit(
      { revenue: 1000, cogs: 300, shipping: 50, fees: 30 },
      120,
    );
    assert.equal(profit, 550);
  });

  it("subtrai reembolsos emitidos quando a REV é bruta", () => {
    const profit = calcNetProfit(
      { revenue: 1000, cogs: 300, shipping: 50, fees: 30, refunds: 80 },
      120,
    );
    assert.equal(profit, 470);
  });

  it("lucro negativo quando custos excedem revenue", () => {
    const profit = calcNetProfit(
      { revenue: 100, cogs: 80, shipping: 30, fees: 10 },
      50,
    );
    assert.equal(profit, -40);
  });

  it("subtrai despesas operacionais (apps/fixos)", () => {
    const profit = calcNetProfit(
      { revenue: 500, cogs: 200, shipping: 0, fees: 0 },
      100,
      50,
    );
    assert.equal(profit, 150);
  });

  it("subtrai chargebacks do lucro líquido", () => {
    const profit = calcNetProfit(
      { revenue: 1000, cogs: 300, shipping: 0, fees: 0 },
      100,
      0,
      90,
    );
    assert.equal(profit, 510);
  });

  it("lucro líquido equals revenue minus every listed cost", () => {
    const revenue = 4806.83;
    const cogs = 1009.47;
    const fees = 151.36;
    const adSpend = 1489.35;
    const profit = calcNetProfit(
      { revenue, cogs, shipping: 0, fees },
      adSpend,
    );
    assert.equal(Math.round(profit * 100) / 100, 2156.65);
  });
});

describe("contributionMarginPct", () => {
  it("devolve 0 quando revenue é zero", () => {
    assert.equal(
      contributionMarginPct({ revenue: 0, cogs: 10, shipping: 0, fees: 0 }),
      0,
    );
  });

  it("calcula margem de contribuição antes do ad spend", () => {
    const pct = contributionMarginPct({
      revenue: 200,
      cogs: 80,
      shipping: 20,
      fees: 0,
    });
    assert.equal(pct, 60);
  });
});

describe("berRoas", () => {
  it("devolve null quando margem de contribuição não é positiva", () => {
    assert.equal(
      berRoas({ revenue: 100, cogs: 90, shipping: 0, fees: 20 }),
      null,
    );
  });

  it("calcula revenue / contribution margin", () => {
    const roas = berRoas({
      revenue: 300,
      cogs: 100,
      shipping: 50,
      fees: 0,
    });
    assert.equal(roas, 1.5);
  });
});

describe("calcPoas", () => {
  it("devolve null quando ad spend é zero", () => {
    assert.equal(calcPoas(500, 0), null);
  });

  it("calcula lucro líquido / ad spend", () => {
    assert.equal(calcPoas(500, 250), 2);
  });

  it("aceita lucro negativo", () => {
    assert.equal(calcPoas(-100, 200), -0.5);
  });
});

describe("formatProfitBreakdown", () => {
  it("explica dias só com ads", () => {
    const text = formatProfitBreakdown(
      { revenue: 0, cogs: 0, fees: 0 },
      48.86,
      (v) => `${v.toFixed(2)}€`,
    );
    assert.match(text, /no sales on this day/);
    assert.match(text, /48\.86/);
  });

  it("indica quando ad spend ainda não foi recorded", () => {
    const text = formatProfitBreakdown(
      { revenue: 100, cogs: 40, fees: 0 },
      0,
      (v) => `${v.toFixed(2)}€`,
      { adSpendKnown: false },
    );
    assert.match(text, /ad spend not filled in/);
    assert.doesNotMatch(text, /ads −/);
    assert.match(text, /60\.00€/);
  });

  it("separa a taxa UE do COGS de produto", () => {
    const text = formatProfitBreakdown(
      { revenue: 1000, cogs: 360, fees: 0, euCustomsFee: 60 },
      0,
      (v) => `${v.toFixed(2)}€`,
    );
    assert.match(text, /COGS −300\.00€/);
    assert.match(text, /EU fee −60\.00€/);
    assert.match(text, /640\.00€/);
  });

  it("mostra outras receitas como lucro", () => {
    const text = formatProfitBreakdown(
      { revenue: 100, cogs: 40, fees: 0 },
      0,
      (v) => `${v.toFixed(2)}€`,
      { otherIncome: 25 },
    );
    assert.match(text, /other income \+25\.00€/);
    assert.match(text, /85\.00€/);
  });

  it("shows the P&L slice after profit share", () => {
    const text = formatProfitBreakdown(
      { revenue: 1000, cogs: 300, fees: 0 },
      200,
      (v) => `${v.toFixed(2)}€`,
      { ownedNetProfit: 250 },
    );
    assert.match(text, /in P&L 250\.00€/);
    assert.match(text, /profit share/);
  });
});

describe("fmtBerRoas", () => {
  it("formata com vírgula decimal", () => {
    assert.equal(fmtBerRoas(2.5), "2,50");
  });

  it("devolve traço quando null", () => {
    assert.equal(fmtBerRoas(null), "—");
  });
});

describe("fmtPoas", () => {
  it("formata com vírgula decimal", () => {
    assert.equal(fmtPoas(1.5), "1,50");
  });

  it("devolve traço quando null", () => {
    assert.equal(fmtPoas(null), "—");
  });
});
