import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveIncrementalAdDateKeys } from "../src/lib/ad-metrics-cursor.ts";

describe("resolveIncrementalAdDateKeys", () => {
  const august = [
    "2026-08-02",
    "2026-08-03",
    "2026-08-04",
    "2026-08-05",
    "2026-08-06",
    "2026-08-07",
    "2026-08-08",
    "2026-08-09",
    "2026-08-10",
    "2026-09-13",
  ];

  it("preenche os buracos mais antigos, não os 14 dias mais novos", () => {
    const keys = resolveIncrementalAdDateKeys({
      allKeys: august,
      today: "2026-09-13",
      maxDays: 90,
      batchSize: 6,
      completeSpendDays: new Set(["2026-08-02", "2026-08-03", "2026-08-04"]),
      completeCampaignDays: new Set(["2026-08-02", "2026-08-03", "2026-08-04"]),
    });
    assert.deepEqual(keys, [
      "2026-08-05",
      "2026-08-06",
      "2026-08-07",
      "2026-08-08",
      "2026-08-09",
      "2026-08-10",
      "2026-09-13",
    ]);
  });

  it("inclui sempre hoje mesmo sem buracos", () => {
    const keys = resolveIncrementalAdDateKeys({
      allKeys: ["2026-09-12", "2026-09-13"],
      today: "2026-09-13",
      maxDays: 14,
      batchSize: 6,
      completeSpendDays: new Set(["2026-09-12", "2026-09-13"]),
      completeCampaignDays: new Set(["2026-09-12", "2026-09-13"]),
    });
    assert.deepEqual(keys, ["2026-09-13"]);
  });
});
