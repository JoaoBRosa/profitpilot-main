import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCsv, csvEscape } from "../src/lib/csv.ts";

describe("csvEscape", () => {
  it("wraps values that contain commas", () => {
    assert.equal(csvEscape("a,b"), '"a,b"');
  });

  it("duplica aspas internas", () => {
    assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  });
});

describe("buildCsv", () => {
  it("builds a header and rows with a UTF-8 BOM", () => {
    const csv = buildCsv(["Name", "Valor"], [["Produto A", 10]]);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes("Name,Valor"));
    assert.ok(csv.includes("Produto A,10"));
  });
});
