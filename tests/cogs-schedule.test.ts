import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cogsScheduleAppliesEuFee,
  cogsScheduleIncludesEuFeeOnDate,
  ensureCogsSchedule,
  formatCogsScheduleRangeLabel,
  nextCogsScheduleFromKey,
  resolveCogsScheduleForDateKey,
  shiftDateKey,
} from "../src/lib/cogs-schedule.ts";
import { appliesAutoEuCustomsFees } from "../src/lib/cogs-modes.ts";

describe("cogs schedule", () => {
  const floor = "2026-01-01";
  const schedule = [
    {
      effectiveFromKey: "2026-01-01",
      cogsPercent: 35,
      cogsPercentIncludesEuFee: false,
    },
    {
      effectiveFromKey: "2026-12-01",
      cogsPercent: 37,
      cogsPercentIncludesEuFee: true,
    },
  ];

  it("resolves the structure that applies on the order date", () => {
    const before = resolveCogsScheduleForDateKey(
      schedule,
      { cogsPercent: 37, cogsPercentIncludesEuFee: true },
      "2026-11-30",
      floor,
    );
    assert.equal(before?.cogsPercent, 35);
    assert.equal(before?.cogsPercentIncludesEuFee, false);

    const after = resolveCogsScheduleForDateKey(
      schedule,
      { cogsPercent: 37, cogsPercentIncludesEuFee: true },
      "2026-12-01",
      floor,
    );
    assert.equal(after?.cogsPercent, 37);
    assert.equal(after?.cogsPercentIncludesEuFee, true);
  });

  it("seeds a legacy store from the current percent without inventing extra rows", () => {
    const seeded = ensureCogsSchedule(
      [],
      { cogsPercent: 35, cogsPercentIncludesEuFee: false },
      floor,
    );
    assert.equal(seeded.length, 1);
    assert.equal(seeded[0]!.effectiveFromKey, floor);
    assert.equal(seeded[0]!.cogsPercent, 35);
    assert.equal(seeded[0]!.cogsPercentIncludesEuFee, false);
  });

  it("adds the EU fee only on days whose structure does not include it", () => {
    assert.equal(
      cogsScheduleIncludesEuFeeOnDate(
        schedule,
        { cogsPercent: 37, cogsPercentIncludesEuFee: true },
        "2026-11-15",
        floor,
      ),
      false,
    );
    assert.equal(
      cogsScheduleIncludesEuFeeOnDate(
        schedule,
        { cogsPercent: 37, cogsPercentIncludesEuFee: true },
        "2026-12-02",
        floor,
      ),
      true,
    );
    assert.equal(cogsScheduleAppliesEuFee(schedule, true), true);
    assert.equal(
      appliesAutoEuCustomsFees("percent", {
        cogsPercentIncludesEuFee: true,
        cogsScheduleAppliesEuFee: true,
      }),
      true,
    );
  });

  it("knows the window until the next structure", () => {
    assert.equal(nextCogsScheduleFromKey(schedule, "2026-01-01"), "2026-12-01");
    assert.equal(nextCogsScheduleFromKey(schedule, "2026-12-01"), null);
  });

  it("labels a closed range and an open-ended period", () => {
    assert.equal(shiftDateKey("2026-12-01", -1), "2026-11-30");
    assert.equal(
      formatCogsScheduleRangeLabel("2026-01-01", "2026-12-01"),
      "From 1/1/2026 to 11/30/2026",
    );
    assert.equal(
      formatCogsScheduleRangeLabel("2026-12-01", null),
      "From 12/1/2026 onwards",
    );
  });
});
