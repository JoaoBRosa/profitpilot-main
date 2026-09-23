import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  preferGoogleAdsDiagnosis,
  rewriteStaleGoogleAdsSyncError,
} from "../src/lib/google-ads-sync-error.ts";

describe("rewriteStaleGoogleAdsSyncError", () => {
  it("substitui o pedido antigo de Admin", () => {
    const stale =
      "A API recusou ler a conta (2277291786) com este Gmail (USER_PERMISSION_DENIED). O Gmail já pode estar em Users: muda o acesso de Standard para Admin, depois em ProfitPilot clica «Autorizar outro Gmail».";
    const out = rewriteStaleGoogleAdsSyncError(stale) ?? "";
    assert.match(out, /don’t switch to Admin/);
    assert.match(out, /Explorer/);
  });
});

describe("preferGoogleAdsDiagnosis", () => {
  it("não deixa o sync de campanhas apagar o diagnóstico", () => {
    const kept = preferGoogleAdsDiagnosis(
      "Diagnóstico Google Ads (227-729-1786)\n(2) OK",
      "A API recusou ler a conta (2277291786) com este Gmail (USER_PERMISSION_DENIED).",
    );
    assert.match(kept, /Diagnóstico Google Ads/);
  });
});
