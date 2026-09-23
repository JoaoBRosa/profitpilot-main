import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GoogleAdsApiError,
  accountOptionFromCustomerClient,
  extractGoogleAdsApiError,
  explainGoogleAdsLinkFailure,
  explainIncompleteGoogleAccountList,
  formatGoogleCustomerId,
  formatGoogleAdsPermissionChecklist,
  googleAdsLoginAttemptOrder,
  humanizeGoogleAdsError,
  interpretGoogleAdsPermissionChecks,
  isGoogleAdsDeveloperTokenTestError,
  normalizeCustomerId,
  uniqueCustomerIds,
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

  it("pede reautorizar, não Admin, em USER_PERMISSION_DENIED", () => {
    const msg = humanizeGoogleAdsError(
      "USER_PERMISSION_DENIED — User doesn't have permission to access customer.",
      "2277291786",
    );
    assert.match(msg, /2277291786/);
    assert.match(msg, /Standard/);
    assert.doesNotMatch(msg, /muda o acesso de Standard para Admin/);
    assert.doesNotMatch(msg, /Test só acede/);
  });

  it("ACTION_NOT_PERMITTED do projecto Cloud conta como Test, mesmo com PERMISSION_DENIED no mesmo texto", () => {
    const msg = humanizeGoogleAdsError(
      "ACTION_NOT_PERMITTED — The Google Cloud project is only approved for use with test accounts. To access non-test accounts, apply for Explorer, Basic or Standard access. — PERMISSION_DENIED — The caller does not have permission",
      "2277291786",
    );
    assert.match(msg, /Test/);
    assert.match(msg, /Explorer/);
    assert.doesNotMatch(msg, /muda o acesso de Standard para Admin/);
  });
});

describe("explainGoogleAdsLinkFailure", () => {
  it("rejeita MCC igual ao cliente", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "2277291786",
      accessibleIds: ["9999999999"],
    });
    assert.match(msg, /manager account/);
    assert.match(msg, /FAILED/);
  });

  it("quando o Gmail não acede à MCC", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["9999999999"],
    });
    assert.match(msg, /cannot open MCC/);
    assert.match(msg, /FAILED/);
  });

  it("quando a MCC não lista o cliente", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["1111111111"],
      clientIdsUnderMcc: ["5555555555"],
    });
    assert.match(msg, /does not list 227-729-1786 as a client/);
  });

  it("quando MCC vê o cliente mas o Search recusa — não culpa o token Test", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      mccId: "1111111111",
      accessibleIds: ["1111111111"],
      clientIdsUnderMcc: ["2277291786"],
      searchAttempts: [
        {
          loginHeader: "1111111111",
          ok: false,
          error: "USER_PERMISSION_DENIED — User doesn't have permission",
        },
      ],
    });
    assert.match(msg, /WARNING/);
    assert.doesNotMatch(msg, /Quase sempre o developer token está em Test/);
    assert.doesNotMatch(msg, /muda este Gmail para Admin/);
  });

  it("quando o Gmail lista a conta mas o Search falha — não culpa o token Test nem sugere clientes como MCC", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      accessibleIds: ["2277291786", "6647197893", "2841280099"],
    });
    assert.match(msg, /Google Ads diagnosis/);
    assert.match(msg, /227-729-1786/);
    assert.doesNotMatch(msg, /Test só lê/);
    assert.doesNotMatch(msg, /6647197893 ou 2841280099/);
  });
});

describe("formatGoogleCustomerId", () => {
  it("formata 10 dígitos com hífens", () => {
    assert.equal(formatGoogleCustomerId("3071508958"), "307-150-8958");
    assert.equal(formatGoogleCustomerId("307-150-8958"), "307-150-8958");
  });
});

describe("uniqueCustomerIds", () => {
  it("normaliza, ignora invalids e duplicados", () => {
    assert.deepEqual(
      uniqueCustomerIds(["307-150-8958", "2277291786"], ["3071508958", "abc"]),
      ["3071508958", "2277291786"],
    );
  });
});

describe("accountOptionFromCustomerClient", () => {
  it("inclui contas hidden e canceladas, ignora a MCC e CLOSED", () => {
    const hidden = accountOptionFromCustomerClient(
      {
        clientCustomer: "customers/1636851007",
        descriptiveName: "Laoise Dublin",
        currencyCode: "EUR",
        hidden: true,
        status: "ENABLED",
      },
      "3071508958",
    );
    assert.equal(hidden?.id, "1636851007");
    assert.match(hidden?.name ?? "", /hidden/);
    assert.equal(hidden?.loginCustomerId, "3071508958");

    const canceled = accountOptionFromCustomerClient(
      {
        clientCustomer: "customers/1060397391",
        descriptiveName: "FR Atelier Lorrain #2",
        status: "CANCELED",
      },
      "3071508958",
    );
    assert.match(canceled?.name ?? "", /canceled/);

    const selfMcc = accountOptionFromCustomerClient(
      {
        clientCustomer: "customers/3071508958",
        descriptiveName: "BettencourtRosa LLC",
        manager: true,
        status: "ENABLED",
      },
      "3071508958",
    );
    assert.equal(selfMcc, null);

    const closed = accountOptionFromCustomerClient(
      {
        clientCustomer: "customers/1111111111",
        status: "CLOSED",
      },
      "3071508958",
    );
    assert.equal(closed, null);
  });
});

describe("explainIncompleteGoogleAccountList", () => {
  it("pede a MCC quando só há contas directas", () => {
    const msg = explainIncompleteGoogleAccountList({
      accessibleIds: ["2277291786", "6647197893", "2841280099"],
      requestedManagerIds: [],
      expandedManagerIds: ["2277291786", "6647197893", "2841280099"],
      failedManagerIds: [],
      accountCount: 3,
    });
    assert.match(msg ?? "", /307-150-8958/);
    assert.match(msg ?? "", /direct user/);
  });

  it("explica quando a MCC não abre na API", () => {
    const msg = explainIncompleteGoogleAccountList({
      accessibleIds: ["2277291786", "2841280099"],
      requestedManagerIds: ["307-150-8958"],
      expandedManagerIds: ["2277291786"],
      failedManagerIds: ["3071508958"],
      accountCount: 2,
    });
    assert.match(msg ?? "", /Couldn’t open MCC 307-150-8958/);
    assert.match(msg ?? "", /227-729-1786/);
  });

  it("explica quando a MCC está na lista mas os clientes não vêm", () => {
    const msg = explainIncompleteGoogleAccountList({
      accessibleIds: ["3071508958", "1021879011"],
      requestedManagerIds: ["307-150-8958"],
      expandedManagerIds: [],
      failedManagerIds: ["3071508958"],
      accountCount: 2,
      expansionError: "UNRECOGNIZED_FIELD",
    });
    assert.match(msg ?? "", /can access MCC 307-150-8958/);
    assert.match(msg ?? "", /UNRECOGNIZED_FIELD/);
    assert.doesNotMatch(msg ?? "", /authuser/);
  });
});

describe("googleAdsLoginAttemptOrder", () => {
  it("se o Gmail é user directo, tenta a conta cliente antes dos outros IDs", () => {
    assert.deepEqual(
      googleAdsLoginAttemptOrder({
        customerId: "2277291786",
        preferred: "307-150-8958",
        accessibleIds: ["2277291786", "1021879011", "3071508958"],
      }),
      ["2277291786", "3071508958", "1021879011"],
    );
  });

  it("tenta a MCC primeiro quando a conta não está na lista directa", () => {
    assert.deepEqual(
      googleAdsLoginAttemptOrder({
        customerId: "2277291786",
        preferred: "307-150-8958",
        accessibleIds: ["1021879011", "3071508958"],
      }),
      ["3071508958", "1021879011", "2277291786"],
    );
  });
});

describe("isGoogleAdsDeveloperTokenTestError", () => {
  it("só dispara no código do token, não em USER_PERMISSION_DENIED", () => {
    assert.equal(
      isGoogleAdsDeveloperTokenTestError(
        "DEVELOPER_TOKEN_NOT_APPROVED — The developer token is only approved for use with test accounts.",
      ),
      true,
    );
    assert.equal(
      isGoogleAdsDeveloperTokenTestError(
        "USER_PERMISSION_DENIED — User doesn't have permission to access customer.",
      ),
      false,
    );
    assert.equal(
      isGoogleAdsDeveloperTokenTestError(
        "ACTION_NOT_PERMITTED — The Google Cloud project is only approved for use with test accounts. To access non-test accounts, apply for Explorer, Basic or Standard access. — PERMISSION_DENIED — The caller does not have permission",
      ),
      true,
    );
  });
});

describe("interpretGoogleAdsPermissionChecks", () => {
  it("Louise Mael 227 via MCC 307: Gmail na MCC, token OK, MCC lista cliente, Search recusa", () => {
    const facts = {
      loginEmail: "joao.bettencourtrosa@gmail.com",
      customerId: "2277291786",
      storedMcc: "3071508958",
      accessibleIds: [
        "3071508958",
        "1021879011",
        "2063815882",
        "2435174495",
        "2814596156",
        "3519673629",
        "3672642545",
      ],
      mccClientIds: ["2277291786", "1636851007"],
      searchAttempts: [
        {
          loginHeader: null,
          ok: false,
          error:
            "USER_PERMISSION_DENIED — User doesn't have permission to access customer.",
        },
        {
          loginHeader: "3071508958",
          ok: false,
          error:
            "USER_PERMISSION_DENIED — User doesn't have permission to access customer.",
        },
      ],
    };
    const interpreted = interpretGoogleAdsPermissionChecks(facts);
    assert.equal(interpreted.checks.find((c) => c.id === "gmail")?.status, "warn");
    assert.equal(
      interpreted.checks.find((c) => c.id === "developer_token")?.status,
      "ok",
    );
    assert.equal(interpreted.checks.find((c) => c.id === "mcc")?.status, "warn");
    assert.equal(
      interpreted.checks.find((c) => c.id === "customer_id")?.status,
      "ok",
    );
    const summary = formatGoogleAdsPermissionChecklist(interpreted, facts);
    assert.match(summary, /\(1\) Gmail in Settings: WARNING/);
    assert.match(summary, /\(2\) Developer token Basic\/Standard: OK/);
    assert.match(summary, /\(3\) MCC when connecting: WARNING/);
    assert.match(summary, /\(4\) Customer ID: OK/);
    assert.match(summary, /did not return ACTION_NOT_PERMITTED/);
    assert.match(summary, /Manual spend still works/);
    assert.match(summary, /don’t need Admin/);
    assert.match(summary, /Standard is enough/);
    assert.doesNotMatch(summary, /muda este Gmail para Admin/);
    assert.doesNotMatch(summary, /Pede Basic\/Standard no Google Ads API Center/);
  });

  it("marca o token Test só com DEVELOPER_TOKEN_NOT_APPROVED", () => {
    const interpreted = interpretGoogleAdsPermissionChecks({
      customerId: "2277291786",
      accessibleIds: [],
      searchAttempts: [
        {
          loginHeader: null,
          ok: false,
          error:
            "DEVELOPER_TOKEN_NOT_APPROVED — The developer token is only approved for use with test accounts.",
        },
      ],
    });
    assert.equal(
      interpreted.checks.find((c) => c.id === "developer_token")?.status,
      "fail",
    );
    assert.match(interpreted.nextStep, /Basic|Explorer/);
  });

  it("Louise Mael: Gmail Standard na lista, Search ACTION_NOT_PERMITTED — token Test, não Admin", () => {
    const testErr =
      "ACTION_NOT_PERMITTED — The Google Cloud project is only approved for use with test accounts. To access non-test accounts, apply for Explorer, Basic or Standard access. — PERMISSION_DENIED — The caller does not have permission";
    const facts = {
      loginEmail: "joao.bettencourtrosa@gmail.com",
      customerId: "2277291786",
      storedMcc: "3071508958",
      accessibleIds: [
        "2277291786",
        "3519673629",
        "3672642545",
        "3071508958",
        "1021879011",
      ],
      mccClientIds: ["2277291786"],
      searchAttempts: [
        { loginHeader: null, ok: false, error: testErr },
        { loginHeader: "3071508958", ok: false, error: testErr },
      ],
    };
    const interpreted = interpretGoogleAdsPermissionChecks(facts);
    assert.equal(interpreted.checks.find((c) => c.id === "gmail")?.status, "ok");
    assert.equal(
      interpreted.checks.find((c) => c.id === "developer_token")?.status,
      "fail",
    );
    assert.equal(interpreted.checks.find((c) => c.id === "mcc")?.status, "ok");
    const summary = formatGoogleAdsPermissionChecklist(interpreted, facts);
    assert.match(summary, /Standard in Users is enough/);
    assert.match(summary, /ACTION_NOT_PERMITTED/);
    assert.match(summary, /Explorer/);
    assert.doesNotMatch(summary, /muda este Gmail para Admin/);
    assert.match(interpreted.nextStep, /Explorer/);
    assert.match(interpreted.nextStep, /Standard/);
  });
});
