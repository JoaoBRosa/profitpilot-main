import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  readGoogleAdsOAuthState,
  signGoogleAdsOAuthState,
} from "../src/lib/google-oauth-state.ts";

describe("Google Ads OAuth state", () => {
  it("assina e lê store + returnTo sem cookie", () => {
    process.env.GOOGLE_ADS_CLIENT_SECRET = "unit-test-secret";
    const state = signGoogleAdsOAuthState({
      returnTo: "anuncios",
      storeId: "64b0f2a1c2d3e4f506070809",
    });
    const parsed = readGoogleAdsOAuthState(state);
    assert.equal(parsed?.returnTo, "anuncios");
    assert.equal(parsed?.storeId, "64b0f2a1c2d3e4f506070809");
  });

  it("rejeita assinatura adulterada", () => {
    process.env.GOOGLE_ADS_CLIENT_SECRET = "unit-test-secret";
    const state = signGoogleAdsOAuthState({ returnTo: "definicoes" });
    const tampered = `${state.slice(0, -2)}aa`;
    assert.equal(readGoogleAdsOAuthState(tampered), null);
  });
});
