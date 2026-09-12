import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GoogleAdsApiError,
  accountOptionFromCustomerClient,
  extractGoogleAdsApiError,
  explainGoogleAdsLinkFailure,
  explainIncompleteGoogleAccountList,
  formatGoogleCustomerId,
  googleAdsLoginAttemptOrder,
  humanizeGoogleAdsError,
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

  it("pede convite directo na conta cliente, não culpa o token Test", () => {
    const msg = humanizeGoogleAdsError(
      "USER_PERMISSION_DENIED — User doesn't have permission to access customer.",
      "2277291786",
    );
    assert.match(msg, /2277291786/);
    assert.match(msg, /Admin/);
    assert.match(msg, /Autorizar/);
    assert.doesNotMatch(msg, /Test só acede/);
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

  it("quando o Gmail lista a conta mas o Search falha — não culpa o token Test nem sugere clientes como MCC", () => {
    const msg = explainGoogleAdsLinkFailure({
      customerId: "2277291786",
      accessibleIds: ["2277291786", "6647197893", "2841280099"],
    });
    assert.match(msg, /Search falhou/);
    assert.match(msg, /ligar/);
    assert.doesNotMatch(msg, /Test/);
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
  it("normaliza, ignora inválidos e duplicados", () => {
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
    assert.match(hidden?.name ?? "", /oculta/);
    assert.equal(hidden?.loginCustomerId, "3071508958");

    const canceled = accountOptionFromCustomerClient(
      {
        clientCustomer: "customers/1060397391",
        descriptiveName: "FR Atelier Lorrain #2",
        status: "CANCELED",
      },
      "3071508958",
    );
    assert.match(canceled?.name ?? "", /cancelada/);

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
    assert.match(msg ?? "", /utilizador directo/);
  });

  it("explica quando a MCC não abre na API", () => {
    const msg = explainIncompleteGoogleAccountList({
      accessibleIds: ["2277291786", "2841280099"],
      requestedManagerIds: ["307-150-8958"],
      expandedManagerIds: ["2277291786"],
      failedManagerIds: ["3071508958"],
      accountCount: 2,
    });
    assert.match(msg ?? "", /Não foi possível abrir a MCC 307-150-8958/);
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
    assert.match(msg ?? "", /acede à MCC 307-150-8958/);
    assert.match(msg ?? "", /UNRECOGNIZED_FIELD/);
    assert.doesNotMatch(msg ?? "", /authuser/);
  });
});

describe("googleAdsLoginAttemptOrder", () => {
  it("se o Gmail é utilizador directo, tenta a conta cliente antes dos outros IDs", () => {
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
