import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isWonDispute,
  wonChargebackRevenueDateKey,
} from "../src/lib/won-chargeback.ts";

describe("won chargeback revenue day", () => {
  it("treats Shopify WON as won", () => {
    assert.equal(isWonDispute("WON"), true);
    assert.equal(isWonDispute("won"), true);
    assert.equal(isWonDispute("lost"), false);
    assert.equal(isWonDispute("under_review"), false);
  });

  it("dates the amount to the win day in the store timezone", () => {
    const key = wonChargebackRevenueDateKey(
      "WON",
      new Date("2026-11-02T00:30:00.000Z"),
      "Europe/Lisbon",
    );
    assert.equal(key, "2026-11-02");
  });

  it("uses the previous civil day when the win is still the prior evening locally", () => {
    const key = wonChargebackRevenueDateKey(
      "won",
      new Date("2026-11-02T00:30:00.000Z"),
      "America/New_York",
    );
    assert.equal(key, "2026-11-01");
  });

  it("skips disputes that are not won or have no finalize date", () => {
    assert.equal(
      wonChargebackRevenueDateKey("lost", new Date("2026-11-02T12:00:00.000Z"), "UTC"),
      null,
    );
    assert.equal(wonChargebackRevenueDateKey("won", null, "UTC"), null);
  });
});
