import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyProfitShare,
  formatProfitSharePercent,
  hasCustomProfitShare,
  normalizeProfitSharePercent,
  partnerProfitShare,
} from "../src/lib/profit-share.ts";

describe("normalizeProfitSharePercent", () => {
  it("defaults to 100 when empty", () => {
    assert.equal(normalizeProfitSharePercent(null), 100);
    assert.equal(normalizeProfitSharePercent(""), 100);
    assert.equal(normalizeProfitSharePercent(undefined), 100);
  });

  it("accepts comma decimals", () => {
    assert.equal(normalizeProfitSharePercent("50,5"), 50.5);
  });

  it("clamps to 0–100", () => {
    assert.equal(normalizeProfitSharePercent(-10), 0);
    assert.equal(normalizeProfitSharePercent(140), 100);
  });
});

describe("applyProfitShare", () => {
  it("keeps all profit at 100%", () => {
    assert.equal(applyProfitShare(1000, 100), 1000);
    assert.equal(partnerProfitShare(1000, 100), 0);
  });

  it("takes half the profit at 50%", () => {
    assert.equal(applyProfitShare(1000, 50), 500);
    assert.equal(partnerProfitShare(1000, 50), 500);
  });

  it("keeps the full loss — you take all the costs", () => {
    assert.equal(applyProfitShare(-800, 50), -800);
    assert.equal(partnerProfitShare(-800, 50), 0);
  });

  it("keeps a zero day unchanged", () => {
    assert.equal(applyProfitShare(0, 40), 0);
    assert.equal(partnerProfitShare(0, 40), 0);
  });

  it("puts nothing in the P&L at 0%", () => {
    assert.equal(applyProfitShare(250, 0), 0);
    assert.equal(partnerProfitShare(250, 0), 250);
  });
});

describe("hasCustomProfitShare", () => {
  it("is false at the default", () => {
    assert.equal(hasCustomProfitShare(100), false);
    assert.equal(hasCustomProfitShare(null), false);
  });

  it("is true when the store splits profit", () => {
    assert.equal(hasCustomProfitShare(40), true);
    assert.equal(hasCustomProfitShare(0), true);
  });
});

describe("formatProfitSharePercent", () => {
  it("uses a comma decimal", () => {
    assert.equal(formatProfitSharePercent(50.5), "50,5");
    assert.equal(formatProfitSharePercent(100), "100");
  });
});
