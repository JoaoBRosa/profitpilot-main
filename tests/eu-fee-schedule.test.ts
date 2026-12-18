import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  defaultEuFeeSchedule,
  ensureEuFeeSchedule,
  resolveEuFeeEurForDateKey,
} from "../src/lib/eu-fee-schedule.ts";

describe("eu fee schedule", () => {
  it("keeps €3 until 31 Oct 2026 and uses €5 from 1 Nov onwards", () => {
    const schedule = defaultEuFeeSchedule();
    assert.equal(resolveEuFeeEurForDateKey(schedule, "2026-10-31"), 3);
    assert.equal(resolveEuFeeEurForDateKey(schedule, "2026-11-01"), 5);
    assert.equal(resolveEuFeeEurForDateKey(schedule, "2026-12-18"), 5);
  });

  it("seeds stores with no saved calendar from the default dated fees", () => {
    const seeded = ensureEuFeeSchedule([]);
    assert.equal(seeded.length, 2);
    assert.equal(seeded[0]!.feePerOrderEur, 3);
    assert.equal(seeded[1]!.effectiveFromKey, "2026-11-01");
    assert.equal(seeded[1]!.feePerOrderEur, 5);
  });

  it("uses a saved past-date edit instead of the default", () => {
    const schedule = [
      { effectiveFromKey: "2026-06-26", feePerOrderEur: 3 },
      { effectiveFromKey: "2026-11-01", feePerOrderEur: 4.5 },
    ];
    assert.equal(resolveEuFeeEurForDateKey(schedule, "2026-11-15"), 4.5);
    assert.equal(resolveEuFeeEurForDateKey(schedule, "2026-10-01"), 3);
  });
});
