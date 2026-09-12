import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cogsFromRevenuePercent,
  isValidCogsPercent,
  orderGrossRevenueAmount,
} from "../src/lib/cogs-percent.ts";

describe("orderGrossRevenueAmount", () => {
  it("soma receita líquida com reembolsos da encomenda", () => {
    assert.equal(orderGrossRevenueAmount(60, 40), 100);
    assert.equal(orderGrossRevenueAmount(100, 0), 100);
    assert.equal(orderGrossRevenueAmount(null, 10), 10);
  });
});

describe("cogsFromRevenuePercent", () => {
  it("aplica a percentagem à receita bruta", () => {
    assert.equal(cogsFromRevenuePercent(100, 30), 30);
    assert.equal(cogsFromRevenuePercent(99.99, 33.3), 33.3);
  });
});

describe("isValidCogsPercent", () => {
  it("aceita 0–100", () => {
    assert.equal(isValidCogsPercent(0), true);
    assert.equal(isValidCogsPercent(30.5), true);
    assert.equal(isValidCogsPercent(100), true);
    assert.equal(isValidCogsPercent(null), false);
    assert.equal(isValidCogsPercent(-1), false);
    assert.equal(isValidCogsPercent(101), false);
  });
});
