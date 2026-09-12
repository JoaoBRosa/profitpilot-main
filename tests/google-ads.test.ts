import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GoogleAdsApiError,
  extractGoogleAdsApiError,
  explainGoogleAdsLinkFailure,
  humanizeGoogleAdsError,
  normalizeCustomerId,
} from "../src/lib/google-ads.ts";

describe("normalizeCustomerId", () => {
  it("remove hífens", () => {
    assert.equal(normalizeCustomerId("123-456-7890"), "1234567890");
  });

  it("mantém dígitos", () => {
    assert.equal(normalizeCustomerId("1234567890"), "1234567890");
  });

  it("rejeita ID curto", () => {
    assert.throws(
      () => normalizeCustomerId("123"),
      GoogleAdsApiError,
    );
  });
});

describe("extractGoogleAdsApiError", () => {
  it("lê authorizationError interno", () => {
    const text = extractGoogleAdsApiError({
      error: {
        message: "The caller does not have permission",
        status: "PERMISSION_DENIED",
        details: [
          {
            errors: [
              {
                errorCode: { authorizationError: "USER_PERMISSION_DENIED" },
                message: "User doesn't have permission to access customer.",
              },
            ],
          },
        ],
      },
    });
    assert.match(text, /USER_PERMISSION_DENIED/);
    assert.match(text, /doesn't have permission/);
  });
});

describe("humanizeGoogleAdsError", () => {
  it("detecta developer token em Test", () => {
    const msg = humanizeGoogleAdsError(
      "DEVELOPER_TOKEN_NOT_APPROVED — The developer token is only approved for use with test accounts.",
    );
    assert.match(msg, /Test/);
    assert.match(msg, /Basic/);
  });
});

describe("explainGoogleAdsLinkFailure", () => {
  it("rejeita MCC igual ao cliente", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "2277291786",
      accessibleIds: ["9999999999"],
    });
    assert.match(msg, /gestora/);
  });

  it("quando o Gmail não acede à MCC", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["9999999999"],
    });
    assert.match(msg, /não tem acesso à MCC/);
  });

  it("quando a MCC não lista o cliente", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["1111111111"],
      clientIdsUnderMcc: ["5555555555"],
    });
    assert.match(msg, /não lista a conta 2277291786/);
  });

  it("quando MCC vê o cliente mas a API recusa — token Test", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["1111111111"],
      clientIdsUnderMcc: ["2277291786"],
    });
    assert.match(msg, /Test/);
  });

  it("quando o Gmail lista a conta mas a API recusa a leitura", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      accessibleIds: ["2277291786", "6647197893", "2841280099"],
    });
    assert.match(msg, /Test/);
    assert.match(msg, /6647197893/);
    assert.match(msg, /2841280099/);
  });
});
