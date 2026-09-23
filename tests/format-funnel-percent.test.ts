import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatFunnelPercent, formatPercent } from "../src/lib/utils.ts";

describe("formatFunnelPercent", () => {
  it("shows two decimals with a comma, e.g. 0,16%", () => {
    assert.equal(formatFunnelPercent(0.16), "0,16%");
    assert.equal(formatPercent(0.16, "pt-PT", 2), "0,16%");
  });

  it("mantém duas casas em valores maiores", () => {
    assert.equal(formatFunnelPercent(2.5), "2,50%");
  });
});
