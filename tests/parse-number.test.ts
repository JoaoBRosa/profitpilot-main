import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseLocaleNumber,
  parseLocaleNumberOrZero,
} from "../src/lib/parse-number.ts";

describe("parseLocaleNumber", () => {
  it("accepts Portuguese comma decimals used for COGS %", () => {
    assert.equal(parseLocaleNumber("30,5"), 30.5);
    assert.equal(parseLocaleNumber("30"), 30);
    assert.equal(parseLocaleNumber("0"), 0);
    assert.equal(parseLocaleNumber(""), null);
    assert.equal(parseLocaleNumber("abc"), null);
  });

  it("treats empty as 0 via parseLocaleNumberOrZero", () => {
    assert.equal(parseLocaleNumberOrZero("30,5"), 30.5);
    assert.equal(parseLocaleNumberOrZero(""), 0);
  });
});
