/**
 * Google Ads API — daily spend via GAQL.
 * @see https://developers.google.com/google-ads/api/docs/start
 *
 * Por conta: refresh token OAuth + customer ID (10 dígitos).
 * Servidor: GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET.
 */

import {
  formatCampaignStatusLabel,
  metricsFromCampaignTotals,
  roasFromCampaign,
  shouldIncludeCampaignForDay,
  type LiveCampaignRow,
} from "@/lib/ad-campaign-types";
import { rewriteStaleGoogleAdsSyncError } from "@/lib/google-ads-sync-error";

/** Versão REST da Google Ads API — v17 está obsoleta; usar v23+ (2026). */
const API_VERSION = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v23";
const GOOGLE_ADS_BASE = `https://googleads.googleapis.com/${API_VERSION}`;

export type GoogleAdAccountOption = {
  id: string;
  name: string;
  currency: string;
  /** MCC a usar na API — preenchido quando a conta vem de um gestor. */
  loginCustomerId?: string;
  manager?: boolean;
  hidden?: boolean;
  status?: string;
};

export type ListGoogleAdAccountsOptions = {
  /** MCC a expandir mesmo que não venha em listAccessibleCustomers. */
  managerCustomerIds?: string[];
};

export type GoogleAdAccountsDiscovery = {
  accounts: GoogleAdAccountOption[];
  accessibleIds: string[];
  expandedManagerIds: string[];
  failedManagerIds: string[];
  hint?: string;
};

export class GoogleAdsApiError extends Error {
  readonly raw?: string;
  constructor(message: string, raw?: string) {
    super(message);
    this.name = "GoogleAdsApiError";
    this.raw = raw;
  }
}

function numFromGoogleMetrics(
  metrics: Record<string, unknown> | undefined,
  ...keys: string[]
): number {
  if (!metrics) return 0;
  for (const key of keys) {
    const raw = metrics[key];
    if (raw === undefined || raw === null) continue;
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

/** Lê valor de conversão para ROAS — só metrics.conversions_value (compras), não all_conversions. */
function googleConversionsFromMetrics(
  metrics: Record<string, unknown> | undefined,
): { conversions: number; conversionValue: number } {
  if (!metrics) return { conversions: 0, conversionValue: 0 };

  const conversions = numFromGoogleMetrics(metrics, "conversions");
  const conversionValue = numFromGoogleMetrics(
    metrics,
    "conversionsValue",
    "conversions_value",
  );

  return { conversions, conversionValue };
}

type GoogleCampaignDayRow = {
  campaign?: { id?: string; name?: string; status?: string };
  metrics?: Record<string, unknown>;
  customer?: { currencyCode?: string };
};

function mergeGoogleCampaignDayRows(
  trafficRows: GoogleCampaignDayRow[],
  convRows: GoogleCampaignDayRow[],
): GoogleCampaignDayRow[] {
  const convById = new Map<string, Record<string, unknown>>();
  for (const row of convRows) {
    const id = String(row.campaign?.id ?? "").trim();
    if (!id || !row.metrics) continue;
    convById.set(id, row.metrics);
  }

  const merged: GoogleCampaignDayRow[] = [];
  const seen = new Set<string>();

  for (const row of trafficRows) {
    const id = String(row.campaign?.id ?? "").trim();
    if (!id) continue;
    seen.add(id);
    const convMetrics = convById.get(id);
    merged.push({
      ...row,
      metrics: convMetrics ? { ...row.metrics, ...convMetrics } : row.metrics,
    });
  }

  for (const row of convRows) {
    const id = String(row.campaign?.id ?? "").trim();
    if (!id || seen.has(id)) continue;
    const { conversions, conversionValue } = googleConversionsFromMetrics(row.metrics);
    if (conversions <= 0 && conversionValue <= 0) continue;
    merged.push(row);
  }

  return merged;
}

/**
 * Campanhas por dia — dois pedidos GAQL (documentação Google).
 * Tráfego e conversões separados para evitar INVALID_ARGUMENT ao misturar métricas.
 * @see https://developers.google.com/google-ads/api/docs/conversions/reporting
 */
async function fetchGoogleCampaignDayRows(
  accessToken: string,
  customerId: string,
  dateKey: string,
  loginCustomerId: string | undefined,
  includeStatus: boolean,
): Promise<GoogleCampaignDayRow[]> {
  const idFields = includeStatus
    ? "campaign.id, campaign.name, campaign.status, "
    : "campaign.id, ";

  const trafficQuery =
    `SELECT ${idFields}metrics.cost_micros, metrics.impressions, metrics.clicks, ` +
    `customer.currency_code FROM campaign WHERE segments.date = '${dateKey}'`;

  const trafficRows = await googleAdsSearch<GoogleCampaignDayRow>(
    accessToken,
    customerId,
    trafficQuery,
    loginCustomerId,
  );

  let convRows: GoogleCampaignDayRow[] = [];
  try {
    convRows = await googleAdsSearch<GoogleCampaignDayRow>(
      accessToken,
      customerId,
      `SELECT campaign.id, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date = '${dateKey}'`,
      loginCustomerId,
    );
  } catch {
    /* sem conversões — mantém tráfego */
  }

  return mergeGoogleCampaignDayRows(trafficRows, convRows);
}

function requireGoogleOAuthEnv() {
  const clientId = process.env.GOOGLE_ADS_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_ADS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleAdsApiError(
      "Google OAuth is not configured (GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET).",
    );
  }
  return { clientId, clientSecret };
}

function requireGoogleApiEnv() {
  const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim();
  const { clientId, clientSecret } = requireGoogleOAuthEnv();
  if (!developerToken) {
    throw new GoogleAdsApiError(
      "Google Ads API is not configured on the server — GOOGLE_ADS_DEVELOPER_TOKEN is missing on Vercel. You can save the account with a Customer ID; automatic sync only works after you set the token.",
    );
  }
  return { developerToken, clientId, clientSecret };
}

/** @deprecated use requireGoogleApiEnv — mantido para chamadas internas à Ads API. */
function requireGoogleEnv() {
  return requireGoogleApiEnv();
}

/** Diagnóstico — OAuth pode funcionar só com client id/secret; a API exige também developer token. */
export function googleAdsServerConfigStatus(): {
  clientIdConfigured: boolean;
  clientSecretConfigured: boolean;
  developerTokenConfigured: boolean;
  apiReady: boolean;
  apiVersion: string;
} {
  const clientIdConfigured = Boolean(process.env.GOOGLE_ADS_CLIENT_ID?.trim());
  const clientSecretConfigured = Boolean(
    process.env.GOOGLE_ADS_CLIENT_SECRET?.trim(),
  );
  const developerTokenConfigured = Boolean(
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim(),
  );
  return {
    clientIdConfigured,
    clientSecretConfigured,
    developerTokenConfigured,
    apiReady:
      clientIdConfigured && clientSecretConfigured && developerTokenConfigured,
    apiVersion: API_VERSION,
  };
}

/** Testa se o developer token responde (sem expor o token). */
export async function probeGoogleAdsApiAccess(
  refreshToken: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await listGoogleAdAccounts(refreshToken);
    return { ok: true };
  } catch (e) {
    const raw = e instanceof GoogleAdsApiError ? e.message : "Erro desconhecido.";
    return { ok: false, error: humanizeGoogleAdsError(raw) };
  }
}

export function isGoogleAdsServerConfigError(message: string): boolean {
  return (
    message.includes("Google Ads API is not configured on the server") ||
    message.includes("falta GOOGLE_ADS_DEVELOPER_TOKEN")
  );
}

/** Valida formato local do Customer ID (sem chamar a API). */
export function resolveGoogleCustomerIdLocal(
  customerId: string,
): { id: string; name: string } {
  const id = normalizeCustomerId(customerId);
  return { id, name: `Google Ads ${id}` };
}

export function normalizeCustomerId(id: string): string {
  const digits = id.replace(/\D/g, "");
  if (digits.length < 10) {
    throw new GoogleAdsApiError("Invalid Customer ID (10 digits, no dashes).");
  }
  return digits;
}

/** Como o Google Ads mostra o Customer ID (307-150-8958). */
export function formatGoogleCustomerId(id: string): string {
  const digits = id.replace(/\D/g, "");
  if (digits.length !== 10) return id.replace(/\D/g, "") || id;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function tryNormalizeCustomerId(
  id: string | undefined | null,
): string | undefined {
  if (!id) return undefined;
  const digits = id.replace(/\D/g, "");
  return digits.length >= 10 ? digits : undefined;
}

export function uniqueCustomerIds(
  ...groups: Array<Array<string | undefined | null>>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const group of groups) {
    for (const raw of group) {
      const id = tryNormalizeCustomerId(raw);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function googleAdsLoginAttemptOrder(input: {
  customerId: string;
  preferred?: string | null;
  envLogin?: string | null;
  accessibleIds: string[];
}): string[] {
  const cid = input.customerId.replace(/\D/g, "");
  const accessible = uniqueCustomerIds(input.accessibleIds);
  const others = accessible.filter((id) => id !== cid);
  if (accessible.includes(cid)) {
    return uniqueCustomerIds([cid], [input.preferred], [input.envLogin], others);
  }
  return uniqueCustomerIds(
    [input.preferred],
    [input.envLogin],
    others,
    [cid],
  );
}

export async function refreshGoogleAccessToken(
  refreshToken: string,
): Promise<string> {
  const { clientId, clientSecret } = requireGoogleOAuthEnv();
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken.trim(),
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const json = (await res.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new GoogleAdsApiError(
      json.error_description ??
        json.error ??
        "Couldn’t refresh the Google token.",
    );
  }
  return json.access_token;
}

export function isGooglePermissionError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes("permission") ||
    m.includes("permission") ||
    m.includes("caller does not have") ||
    m.includes("user_permission_denied") ||
    m.includes("developer_token_not_approved") ||
    m.includes("action_not_permitted") ||
    m.includes("modo test") ||
    m.includes("contas de teste") ||
    m.includes("recusou ler") ||
    m.includes("does not have MCC access")
  );
}

type GoogleAdsErrorJson = {
  error?: {
    message?: string;
    status?: string;
    details?: Array<{
      errors?: Array<{
        message?: string;
        errorCode?: Record<string, string>;
      }>;
    }>;
  };
};

/** Junta a mensagem de topo com errorCode + texto interno da Google Ads API. */
export function extractGoogleAdsApiError(json: unknown): string {
  const error = (json as GoogleAdsErrorJson | null)?.error;
  if (!error) return "";
  const inner = error.details?.flatMap((d) => d.errors ?? []) ?? [];
  const codes = inner
    .flatMap((e) => Object.values(e.errorCode ?? {}))
    .filter(Boolean);
  const messages = inner
    .map((e) => e.message?.trim())
    .filter((m): m is string => Boolean(m));
  return [...codes, ...messages, error.status, error.message]
    .filter(Boolean)
    .join(" — ");
}

export function isGoogleAdsDeveloperTokenTestError(raw: string): boolean {
  const m = raw.toLowerCase();
  return (
    m.includes("developer_token_not_approved") ||
    m.includes("developer token is only approved") ||
    m.includes("not approved for use with") ||
    m.includes("only approved for use with test") ||
    m.includes("apply for explorer") ||
    (m.includes("action_not_permitted") && m.includes("test account")) ||
    (m.includes("test account") &&
      (m.includes("developer") ||
        m.includes("google cloud project") ||
        m.includes("cloud project")))
  );
}

export type GoogleAdsCheckStatus = "ok" | "fail" | "warn";

export type GoogleAdsPermissionCheckId =
  | "gmail"
  | "developer_token"
  | "mcc"
  | "customer_id";

export type GoogleAdsPermissionCheck = {
  id: GoogleAdsPermissionCheckId;
  status: GoogleAdsCheckStatus;
  title: string;
  detail: string;
};

export type GoogleAdsSearchAttemptFact = {
  loginHeader: string | null;
  ok: boolean;
  error?: string;
};

export type GoogleAdsPermissionFacts = {
  loginEmail?: string;
  customerId: string;
  storedMcc?: string;
  accessibleIds: string[];
  accessibleError?: string;
  /** null = a MCC não abriu na API. */
  mccClientIds?: string[] | null;
  mccListError?: string;
  searchAttempts: GoogleAdsSearchAttemptFact[];
};

function formatAccessibleList(ids: string[]): string {
  if (!ids.length) return "nenhuma";
  return ids.map(formatGoogleCustomerId).join(", ");
}

function searchErrorBlob(facts: GoogleAdsPermissionFacts): string {
  return [
    facts.accessibleError,
    facts.mccListError,
    ...facts.searchAttempts.map((a) => a.error),
  ]
    .filter(Boolean)
    .join(" ");
}

function attemptForLogin(
  facts: GoogleAdsPermissionFacts,
  loginId: string | null,
): GoogleAdsSearchAttemptFact | undefined {
  if (loginId === null) {
    return facts.searchAttempts.find((a) => a.loginHeader === null);
  }
  const id = loginId.replace(/\D/g, "");
  return facts.searchAttempts.find(
    (a) => (a.loginHeader ?? "").replace(/\D/g, "") === id,
  );
}

/**
 * Interpreta os quatro pontos do erro antigo (Gmail, token, MCC, Customer ID)
 * com o que a API realmente devolveu — sem culpar Test à toa.
 */
export function interpretGoogleAdsPermissionChecks(
  facts: GoogleAdsPermissionFacts,
): { checks: GoogleAdsPermissionCheck[]; nextStep: string } {
  const cid = facts.customerId.replace(/\D/g, "");
  const mcc = facts.storedMcc?.replace(/\D/g, "") || "";
  const accessible = uniqueCustomerIds(facts.accessibleIds);
  const email = facts.loginEmail?.trim() || "este Gmail";
  const cidFmt = formatGoogleCustomerId(cid);
  const blob = searchErrorBlob(facts);
  const anySearchOk = facts.searchAttempts.some((a) => a.ok);
  const cidDirect = accessible.includes(cid);
  const mccDirect = Boolean(mcc && accessible.includes(mcc));
  const mccListsClient = Boolean(
    mcc && facts.mccClientIds && facts.mccClientIds.includes(cid),
  );
  const mccSearch = mcc ? attemptForLogin(facts, mcc) : undefined;

  let gmailStatus: GoogleAdsCheckStatus;
  let gmailDetail: string;
  if (anySearchOk || cidDirect) {
    gmailStatus = "ok";
    gmailDetail = cidDirect
      ? `${email} appears on the API list for ${cidFmt} (Standard in Users is enough for this). Visible accounts: ${formatAccessibleList(accessible)}.`
      : `${email} does not list ${cidFmt} in listAccessibleCustomers, but Search worked via MCC. Visible accounts: ${formatAccessibleList(accessible)}.`;
  } else if (mccDirect) {
    gmailStatus = "warn";
    gmailDetail =
      `${email} can access MCC ${formatGoogleCustomerId(mcc)} in the API, but ${cidFmt} is not in listAccessibleCustomers yet. ` +
      `Standard in Users is enough — after accepting the invite click “Authorize another Gmail” with the same address so the token can see the account. ` +
      `Visible accounts: ${formatAccessibleList(accessible)}.`;
  } else if (!accessible.length) {
    gmailStatus = "fail";
    gmailDetail =
      `${email} lists no accounts in the API. Confirm it is the Gmail that accepted the invite (Settings and the top-right of Google Ads) and authorize again.`;
  } else {
    gmailStatus = "fail";
    gmailDetail =
      `${email} lists neither ${cidFmt} nor the MCC in the API. Visible accounts: ${formatAccessibleList(accessible)}. ` +
      `This is not the Gmail that has the invite — authorize the one in the top-right of Google Ads.`;
  }

  let tokenStatus: GoogleAdsCheckStatus;
  let tokenDetail: string;
  if (isGoogleAdsDeveloperTokenTestError(blob)) {
    tokenStatus = "fail";
    tokenDetail =
      "Search refused with ACTION_NOT_PERMITTED: the Cloud project / developer token is only approved for test accounts. " +
      "listAccessibleCustomers lists live accounts even in Test — that does not prove Explorer/Basic. " +
      "Request Explorer, Basic or Standard in the Google Ads API Center. The Gmail can stay Standard on the Ads account; Admin does not unlock this error.";
  } else if (accessible.length > 0) {
    tokenStatus = "ok";
    tokenDetail =
      `The token listed live accounts (${formatAccessibleList(accessible)}) and Search did not return ACTION_NOT_PERMITTED. ` +
      `USER_PERMISSION_DENIED is not fixed in the API Center.`;
  } else {
    tokenStatus = "warn";
    tokenDetail =
      "Couldn’t confirm the token level: the API listed no accounts. Only request Explorer/Basic if Search says ACTION_NOT_PERMITTED or Test.";
  }

  let mccStatus: GoogleAdsCheckStatus;
  let mccDetail: string;
  if (!mcc) {
    if (cidDirect || anySearchOk) {
      mccStatus = "ok";
      mccDetail =
        "No MCC saved — not needed if this Gmail is a direct user on the account.";
    } else {
      mccStatus = "fail";
      mccDetail =
        `Account ${cidFmt} is not on this Gmail’s direct list. When linking, enter the MCC Customer ID (BettencourtRosa LLC 307-150-8958), not the store’s.`;
    }
  } else if (mcc === cid) {
    mccStatus = "fail";
    mccDetail = `The MCC field must be the manager account, not ${cidFmt}. Paste 307-150-8958.`;
  } else if (!mccDirect && facts.mccClientIds == null) {
    mccStatus = "fail";
    mccDetail =
      `This Gmail cannot open MCC ${formatGoogleCustomerId(mcc)} in the API` +
      (facts.mccListError ? ` (${facts.mccListError})` : "") +
      `. Confirm the manager ID and that this Gmail is in MCC Users.`;
  } else if (facts.mccClientIds && !mccListsClient) {
    mccStatus = "fail";
    mccDetail = `MCC ${formatGoogleCustomerId(mcc)} does not list ${cidFmt} as a client. The manager ID is wrong, or the account is under another MCC.`;
  } else if (mccListsClient && mccSearch?.ok) {
    mccStatus = "ok";
    mccDetail = `MCC ${formatGoogleCustomerId(mcc)} lists ${cidFmt} and Search with login-customer-id worked.`;
  } else if (mccListsClient || mccDirect) {
    const mccSearchTest = isGoogleAdsDeveloperTokenTestError(
      mccSearch?.error ?? blob,
    );
    if (mccSearchTest) {
      mccStatus = "ok";
      mccDetail =
        `MCC ${formatGoogleCustomerId(mcc)} is correct` +
        (mccListsClient ? ` and lists ${cidFmt} as a client` : "") +
        `. Search was refused because the token/project is in Test, not because the Gmail is Standard or the MCC is wrong.`;
    } else {
      mccStatus = "warn";
      mccDetail =
        `MCC ${formatGoogleCustomerId(mcc)} is correct` +
        (mccListsClient ? ` and lists ${cidFmt} as a client` : "") +
        `. Search with login-customer-id ${formatGoogleCustomerId(mcc)} refused` +
        (mccSearch?.error ? ` (${mccSearch.error})` : "") +
        `. This is the OAuth user’s permission on the client account, not a wrong MCC. Standard is enough to read spend — you don’t need Admin.`;
    }
  } else {
    mccStatus = "warn";
    mccDetail = `Saved MCC: ${formatGoogleCustomerId(mcc)}. Couldn’t confirm the client tree.`;
  }

  const customerOk = cid.length >= 10;
  const customerCheck: GoogleAdsPermissionCheck = {
    id: "customer_id",
    status: customerOk ? "ok" : "fail",
    title: "Customer ID",
    detail: customerOk
      ? `${cidFmt} is in the correct format.`
      : `Invalid Customer ID (${facts.customerId || "empty"}). It is 10 digits, like 227-729-1786.`,
  };

  const checks: GoogleAdsPermissionCheck[] = [
    {
      id: "gmail",
      status: gmailStatus,
      title: "Gmail in Settings",
      detail: gmailDetail,
    },
    {
      id: "developer_token",
      status: tokenStatus,
      title: "Developer token Basic/Standard",
      detail: tokenDetail,
    },
    {
      id: "mcc",
      status: mccStatus,
      title: "MCC when connecting",
      detail: mccDetail,
    },
    customerCheck,
  ];

  let nextStep: string;
  if (anySearchOk) {
    nextStep =
      "The API accepted Search. Click Refresh on Campaigns to pull spend.";
  } else if (tokenStatus === "fail") {
    nextStep =
      "In the Google Ads API Center (the same Cloud project as OAuth) request Explorer, Basic or Standard. Test lists accounts but cannot read spend on live accounts. The Gmail can stay Standard — Admin does not fix ACTION_NOT_PERMITTED.";
  } else if (mccStatus === "fail" && !mcc) {
    nextStep =
      "Connect 227-729-1786 again with MCC 307-150-8958 in the manager field.";
  } else if (mccStatus === "fail" && mcc === cid) {
    nextStep = "Fix the MCC field to 307-150-8958 and connect again.";
  } else if (gmailStatus === "fail" && !mccDirect) {
    nextStep =
      "Authorize the Gmail in the top-right of Google Ads (the one that opens the MCC), then Connect with MCC 307-150-8958.";
  } else {
    nextStep =
      `Standard on the Ads account is enough to read spend. If 227 is already on the API list, the block is not the role. Click “Authorize another Gmail” only if the list still does not show ${cidFmt}. Then Campaigns → Refresh.`;
  }

  return { checks, nextStep };
}

export function formatGoogleAdsPermissionChecklist(
  interpreted: { checks: GoogleAdsPermissionCheck[]; nextStep: string },
  facts: GoogleAdsPermissionFacts,
): string {
  const cidFmt = formatGoogleCustomerId(facts.customerId);
  const statusPt: Record<GoogleAdsCheckStatus, string> = {
    ok: "OK",
    fail: "FAILED",
    warn: "WARNING",
  };
  const numbers: Record<GoogleAdsPermissionCheckId, number> = {
    gmail: 1,
    developer_token: 2,
    mcc: 3,
    customer_id: 4,
  };
  const lines = [`Google Ads diagnosis (${cidFmt})`, ""];
  for (const check of interpreted.checks) {
    lines.push(
      `(${numbers[check.id]}) ${check.title}: ${statusPt[check.status]}`,
    );
    lines.push(`    ${check.detail}`);
    lines.push("");
  }
  const direct = attemptForLogin(facts, null);
  const mccAttempt = facts.storedMcc
    ? attemptForLogin(facts, facts.storedMcc)
    : undefined;
  if (direct || mccAttempt) {
    const bits = [
      direct
        ? `Direct Search: ${direct.ok ? "OK" : direct.error || "failed"}`
        : null,
      mccAttempt
        ? `MCC Search: ${mccAttempt.ok ? "OK" : mccAttempt.error || "failed"}`
        : null,
    ].filter(Boolean);
    if (bits.length) {
      lines.push(bits.join(". ") + ".");
      lines.push("");
    }
  }
  lines.push("Manual spend still works.");
  lines.push(`Next step: ${interpreted.nextStep}`);
  return lines.join("\n").trim();
}

/**
 * Diagnóstico local (sem API) quando o link MCC+cliente falha.
 * `clientIdsUnderMcc` = null se nem sequer conseguimos listar a MCC.
 */
export function explainGoogleAdsLinkFailure(input: {
  customerId: string;
  mccId?: string;
  accessibleIds: string[];
  clientIdsUnderMcc?: string[] | null;
  loginEmail?: string;
  searchAttempts?: GoogleAdsSearchAttemptFact[];
  mccListError?: string;
}): string {
  const facts: GoogleAdsPermissionFacts = {
    loginEmail: input.loginEmail,
    customerId: input.customerId,
    storedMcc: input.mccId,
    accessibleIds: input.accessibleIds,
    mccClientIds: input.clientIdsUnderMcc,
    mccListError: input.mccListError,
    searchAttempts: input.searchAttempts ?? [],
  };
  return formatGoogleAdsPermissionChecklist(
    interpretGoogleAdsPermissionChecks(facts),
    facts,
  );
}

/**
 * Porque o separador Contas API não mostra a árvore do seletor Google Ads.
 * listAccessibleCustomers = contas em que o Gmail é user directo, não a MCC.
 */
export function explainIncompleteGoogleAccountList(input: {
  accessibleIds: string[];
  requestedManagerIds: string[];
  expandedManagerIds: string[];
  failedManagerIds: string[];
  accountCount: number;
  expansionError?: string;
}): string | undefined {
  const accessible = uniqueCustomerIds(input.accessibleIds);
  const requested = uniqueCustomerIds(input.requestedManagerIds);
  const expanded = new Set(uniqueCustomerIds(input.expandedManagerIds));
  const listed = accessible.length
    ? `This Gmail can access directly in the API: ${accessible.map(formatGoogleCustomerId).join(", ")}.`
    : "This Gmail lists no accounts in the API.";

  const failedRequested = requested.filter((id) => !expanded.has(id));
  if (requested.length && failedRequested.length === requested.length) {
    const mcc = formatGoogleCustomerId(failedRequested[0]!);
    const mccIsDirect = accessible.includes(failedRequested[0]!);
    if (mccIsDirect) {
      return (
        `This Gmail can access MCC ${mcc}, but the API refused to list clients` +
        (input.expansionError ? ` (${input.expansionError})` : "") +
        `. ${listed} Ads-selector accounts that are not on this list will not sync spend with this Gmail.`
      );
    }
    return (
      `Couldn’t open MCC ${mcc} with this Gmail. ${listed} ` +
      `The Google Ads selector uses the Gmail in the top-right (authuser) — authorize that same Gmail here. ` +
      `In the MCC: Admin → Access and security → invite accepted.`
    );
  }

  if (
    requested.some((id) => expanded.has(id)) &&
    input.accountCount <= Math.max(accessible.length, 1)
  ) {
    return (
      `MCC ${formatGoogleCustomerId(requested[0]!)} opened in the API but listed no extra clients. ` +
      `Confirm the ID is the manager account (BettencourtRosa LLC, 307-150-8958), not a client. ${listed}`
    );
  }

  if (!requested.length && accessible.length > 0 && input.accountCount <= accessible.length) {
    return (
      `The API only listed ${input.accountCount} account${input.accountCount === 1 ? "" : "s"} where this Gmail is a direct user — not the full Google Ads selector tree. ` +
      `Paste the MCC Customer ID (307-150-8958) and search again.`
    );
  }

  return undefined;
}

/** Manager account ID opcional (contas via MCC). */
function envLoginCustomerId(): string | null {
  const raw = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID?.trim();
  if (!raw) return null;
  try {
    return normalizeCustomerId(raw);
  } catch {
    return null;
  }
}

export function humanizeGoogleAdsError(
  raw: string,
  customerId?: string,
): string {
  const m = raw.toLowerCase();
  const idHint = customerId ? ` (${customerId})` : "";

  if (isGoogleAdsDeveloperTokenTestError(raw)) {
    return (
      "Developer token / Cloud project in Test mode — listAccessibleCustomers works, Search on live accounts does not. " +
      "Request Explorer, Basic or Standard in the Google Ads API Center. Standard on the Ads account is enough; Admin does not unlock this error."
    );
  }
  if (
    m.includes("caller does not have permission") ||
    m.includes("permission_denied") ||
    m.includes("user_permission_denied")
  ) {
    return (
      `The API refused to read the account${idHint} with this Gmail (USER_PERMISSION_DENIED). ` +
      `Standard in Users is enough to read spend — you don’t need Admin. ` +
      `Confirm it is the same Gmail and, if the account is not on the API list yet, click “Authorize another Gmail”.`
    );
  }
  if (m.includes("unauthenticated") || m.includes("developer-token")) {
    return `Developer token ou OAuth rejeitado pela Google: ${raw}`;
  }
  return raw;
}

async function googleAdsSearchOnce<T>(
  accessToken: string,
  customerId: string,
  query: string,
  loginCustomerId?: string,
): Promise<T[]> {
  const { developerToken } = requireGoogleApiEnv();
  const cid = normalizeCustomerId(customerId);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": developerToken,
    "Content-Type": "application/json",
  };
  if (loginCustomerId) {
    headers["login-customer-id"] = loginCustomerId;
  }

  const all: T[] = [];
  let pageToken: string | undefined;
  do {
    const body: { query: string; pageToken?: string } = { query };
    if (pageToken) body.pageToken = pageToken;

    const res = await fetch(
      `${GOOGLE_ADS_BASE}/customers/${cid}/googleAds:search`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        cache: "no-store",
      },
    );
    const json = (await res.json()) as {
      results?: T[];
      nextPageToken?: string;
      error?: { message?: string; status?: string };
    };
    if (!res.ok) {
      const raw =
        extractGoogleAdsApiError(json) ||
        json.error?.message ||
        `Google Ads API HTTP ${res.status}`;
      throw new GoogleAdsApiError(humanizeGoogleAdsError(raw, cid), raw);
    }
    all.push(...(json.results ?? []));
    pageToken = json.nextPageToken || undefined;
  } while (pageToken);

  return all;
}

async function googleAdsSearch<T>(
  accessToken: string,
  customerId: string,
  query: string,
  preferredLoginCustomerId?: string,
): Promise<T[]> {
  const cid = normalizeCustomerId(customerId);
  let accessible: string[] = [];
  try {
    accessible = await fetchAccessibleCustomerIds(accessToken);
  } catch {
    /* ignora */
  }

  const loginIds = googleAdsLoginAttemptOrder({
    customerId: cid,
    preferred: preferredLoginCustomerId,
    envLogin: envLoginCustomerId(),
    accessibleIds: accessible,
  });

  const cidIsDirect = accessible.includes(cid);
  const attempts: (string | undefined)[] = cidIsDirect
    ? [undefined, ...loginIds]
    : [...loginIds, undefined];
  const seen = new Set<string>();
  let lastError: unknown;

  for (const loginId of attempts) {
    const key = loginId ?? "__direct__";
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      return await googleAdsSearchOnce(accessToken, cid, query, loginId);
    } catch (e) {
      lastError = e;
      const msg = e instanceof GoogleAdsApiError ? e.message : String(e);
      if (!isGooglePermissionError(msg)) throw e;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new GoogleAdsApiError("No permission on this Google Ads account.");
}

const GOOGLE_PROBE_QUERY = "SELECT customer.id FROM customer LIMIT 1";

/** Descobre qual login-customer-id (MCC) permite aceder à conta cliente. */
export async function resolveGoogleLoginCustomerId(
  refreshToken: string,
  customerId: string,
  manualLoginCustomerId?: string,
): Promise<string | undefined> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);
  let accessible: string[] = [];
  try {
    accessible = await fetchAccessibleCustomerIds(accessToken);
  } catch {
    /* ignora */
  }

  const order: (string | undefined)[] = [
    manualLoginCustomerId?.trim()
      ? normalizeCustomerId(manualLoginCustomerId)
      : undefined,
    envLoginCustomerId() ?? undefined,
    undefined,
    ...accessible.filter((id) => id !== cid),
    cid,
  ];
  const seen = new Set<string>();

  for (const loginId of order) {
    const key = loginId ?? "__direct__";
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      await googleAdsSearchOnce(accessToken, cid, GOOGLE_PROBE_QUERY, loginId);
      return loginId;
    } catch {
      /* tenta seguinte */
    }
  }

  for (const managerId of accessible) {
    try {
      const clients = await listGoogleClientAccountsUnderManager(
        accessToken,
        managerId,
      );
      if (!clients.some((c) => normalizeCustomerId(c.id) === cid)) continue;
      try {
        await googleAdsSearchOnce(
          accessToken,
          cid,
          GOOGLE_PROBE_QUERY,
          managerId,
        );
        return managerId;
      } catch {
        /* gestor listou mas sem permissão API */
      }
    } catch {
      /* não é gestor */
    }
  }

  return undefined;
}

async function fetchAccessibleCustomerIds(
  accessToken: string,
): Promise<string[]> {
  const { developerToken } = requireGoogleApiEnv();
  const res = await fetch(`${GOOGLE_ADS_BASE}/customers:listAccessibleCustomers`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "developer-token": developerToken,
    },
    cache: "no-store",
  });
  const json = (await res.json()) as {
    resourceNames?: string[];
    error?: { message?: string };
  };
  if (!res.ok) {
    const raw =
      extractGoogleAdsApiError(json) ||
      json.error?.message ||
      "Couldn’t list Google Ads accounts.";
    throw new GoogleAdsApiError(humanizeGoogleAdsError(raw), raw);
  }
  return (json.resourceNames ?? []).map((r) => r.replace("customers/", ""));
}

const CUSTOMER_CLIENT_QUERIES = [
  `SELECT customer_client.client_customer, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager, customer_client.hidden, customer_client.level, customer_client.status FROM customer_client WHERE customer_client.level <= 1`,
  `SELECT customer_client.client_customer, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.level <= 5`,
  `SELECT customer_client.client_customer, customer_client.descriptive_name, customer_client.manager, customer_client.status FROM customer_client`,
];

function parseClientCustomerId(resource: string): string {
  return resource.replace("customers/", "").replace(/\D/g, "");
}

export type CustomerClientFields = {
  clientCustomer?: string;
  id?: string | number;
  descriptiveName?: string;
  currencyCode?: string;
  manager?: boolean;
  hidden?: boolean;
  status?: string;
};

export function shouldIncludeCustomerClientStatus(status?: string): boolean {
  const s = (status ?? "ENABLED").toUpperCase();
  return s !== "CLOSED" && s !== "UNSPECIFIED";
}

/** Converte uma linha customer_client (testável sem a API). */
export function accountOptionFromCustomerClient(
  cc: CustomerClientFields,
  managerId: string,
): GoogleAdAccountOption | null {
  const id = parseClientCustomerId(String(cc.clientCustomer ?? cc.id ?? ""));
  if (!id || id.length < 10) return null;
  if (!shouldIncludeCustomerClientStatus(cc.status)) return null;
  const login = normalizeCustomerId(managerId);
  if (cc.manager && id === login) return null;

  const labels: string[] = [];
  if (cc.manager) labels.push("MCC");
  if (cc.hidden) labels.push("hidden");
  const status = (cc.status ?? "ENABLED").toUpperCase();
  if (status === "CANCELED") labels.push("canceled");
  if (status === "SUSPENDED") labels.push("suspended");

  const base = cc.descriptiveName?.trim() || `Account ${formatGoogleCustomerId(id)}`;
  return {
    id,
    name: labels.length ? `${base} · ${labels.join(" · ")}` : base,
    currency: cc.currencyCode ?? "USD",
    loginCustomerId: login,
    manager: Boolean(cc.manager),
    hidden: Boolean(cc.hidden),
    status,
  };
}

async function listGoogleClientAccountsUnderManager(
  accessToken: string,
  managerId: string,
): Promise<GoogleAdAccountOption[]> {
  let lastError: unknown;
  for (const query of CUSTOMER_CLIENT_QUERIES) {
    try {
      const rows = await googleAdsSearchOnce<{
        customerClient?: CustomerClientFields;
      }>(accessToken, managerId, query, managerId);
      const out: GoogleAdAccountOption[] = [];
      for (const row of rows) {
        const parsed = row.customerClient
          ? accountOptionFromCustomerClient(row.customerClient, managerId)
          : null;
        if (parsed) out.push(parsed);
      }
      return out;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new GoogleAdsApiError("Couldn’t list MCC clients.");
}

async function enrichGoogleAccount(
  accessToken: string,
  customerId: string,
  loginCustomerIds: string[],
): Promise<GoogleAdAccountOption | null> {
  const cid = normalizeCustomerId(customerId);
  const query =
    "SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1";
  const attempts: (string | undefined)[] = [
    undefined,
    envLoginCustomerId() ?? undefined,
    ...loginCustomerIds.filter((id) => id !== cid),
    cid,
  ];
  const seen = new Set<string>();

  for (const loginId of attempts) {
    const key = loginId ?? "__direct__";
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const rows = await googleAdsSearchOnce<{
        customer?: { descriptiveName?: string; currencyCode?: string };
      }>(accessToken, cid, query, loginId);
      const row = rows[0]?.customer;
      if (!row) continue;
      return {
        id: cid,
        name: row.descriptiveName?.trim() || `Account ${cid}`,
        currency: row.currencyCode ?? "USD",
      };
    } catch {
      /* tenta outro login-customer-id */
    }
  }
  return null;
}

function mergeDiscoveredGoogleAccount(
  byId: Map<string, GoogleAdAccountOption>,
  client: GoogleAdAccountOption,
  prefer: boolean,
) {
  const existing = byId.get(client.id);
  if (
    !existing ||
    existing.name.startsWith("Account ") ||
    existing.name.startsWith("Conta ") ||
    prefer
  ) {
    byId.set(client.id, client);
  }
}

/** Lista customers acessíveis com o refresh token (directos + clientes via MCC). */
export async function listGoogleAdAccounts(
  refreshToken: string,
  options?: ListGoogleAdAccountsOptions,
): Promise<GoogleAdAccountOption[]> {
  const result = await discoverGoogleAdAccounts(refreshToken, options);
  return result.accounts;
}

/**
 * Igual a listGoogleAdAccounts, com diagnóstico quando a árvore da MCC não vem.
 * O seletor ads.google.com lista clientes da MCC; listAccessibleCustomers não.
 */
export async function discoverGoogleAdAccounts(
  refreshToken: string,
  options?: ListGoogleAdAccountsOptions,
): Promise<GoogleAdAccountsDiscovery> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const directIds = await fetchAccessibleCustomerIds(accessToken);

  if (directIds.length === 0) {
    throw new GoogleAdsApiError(
      "No Google Ads accounts accessible with this Gmail. Confirm: (1) you authorized the same Gmail in Settings that accepted the invite; (2) the invite was accepted in Google Ads; (3) the developer token is not Test-only. You can connect with a manual Customer ID.",
    );
  }

  const userManagerIds = uniqueCustomerIds(options?.managerCustomerIds ?? []);
  const requestedManagerIds = uniqueCustomerIds(
    userManagerIds,
    [envLoginCustomerId()],
  );
  const queue = uniqueCustomerIds(requestedManagerIds, directIds);

  const byId = new Map<string, GoogleAdAccountOption>();
  for (const id of directIds) {
    byId.set(id, {
      id,
      name: `Account ${formatGoogleCustomerId(id)}`,
      currency: "USD",
    });
  }

  const expandedManagerIds: string[] = [];
  const failedManagerIds: string[] = [];
  const seenManagers = new Set<string>();
  const requested = new Set(requestedManagerIds);
  let expansionError: string | undefined;

  while (queue.length) {
    const managerId = queue.shift()!;
    if (seenManagers.has(managerId)) continue;
    seenManagers.add(managerId);
    try {
      const clients = await listGoogleClientAccountsUnderManager(
        accessToken,
        managerId,
      );
      expandedManagerIds.push(managerId);
      const prefer = requested.has(managerId);
      for (const client of clients) {
        mergeDiscoveredGoogleAccount(byId, client, prefer);
        if (client.manager && client.id !== managerId) {
          queue.push(client.id);
        }
      }
    } catch (e) {
      failedManagerIds.push(managerId);
      if (requested.has(managerId) || userManagerIds.includes(managerId)) {
        expansionError =
          e instanceof GoogleAdsApiError ? e.message : String(e);
      }
    }
  }

  const loginHints = uniqueCustomerIds(requestedManagerIds, directIds);
  for (const id of [...byId.keys()]) {
    const current = byId.get(id)!;
    if (
      !current.name.startsWith("Account ") &&
      !current.name.startsWith("Conta ")
    )
      continue;
    const enriched = await enrichGoogleAccount(accessToken, id, loginHints);
    if (enriched) {
      byId.set(id, {
        ...enriched,
        loginCustomerId: current.loginCustomerId,
      });
    }
  }

  const accounts = [...byId.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "pt"),
  );

  if (accounts.length === 0) {
    throw new GoogleAdsApiError(
      "No Google Ads accounts listed for this Gmail — confirm the invite or use a manual Customer ID.",
    );
  }

  const hint = explainIncompleteGoogleAccountList({
    accessibleIds: directIds,
    requestedManagerIds: userManagerIds,
    expandedManagerIds,
    failedManagerIds: userManagerIds.filter((id) => !expandedManagerIds.includes(id)),
    accountCount: accounts.length,
    expansionError,
  });

  return {
    accounts,
    accessibleIds: directIds,
    expandedManagerIds,
    failedManagerIds,
    hint,
  };
}

export async function verifyGoogleAdAccountAccess(
  refreshToken: string,
  customerId: string,
  manualLoginCustomerId?: string,
): Promise<{ name: string; currency: string; loginCustomerId?: string }> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);
  const loginCustomerId = await resolveGoogleLoginCustomerId(
    refreshToken,
    cid,
    manualLoginCustomerId,
  );

  let accessible: string[] = [];
  try {
    accessible = await fetchAccessibleCustomerIds(accessToken);
  } catch {
    /* ignora */
  }

  const query =
    "SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1";

  const attempts: (string | undefined)[] = [
    loginCustomerId,
    manualLoginCustomerId?.trim()
      ? normalizeCustomerId(manualLoginCustomerId)
      : undefined,
    envLoginCustomerId() ?? undefined,
    undefined,
    ...accessible.filter((id) => id !== cid),
    cid,
  ];
  const seen = new Set<string>();

  for (const loginId of attempts) {
    const key = loginId ?? "__direct__";
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const rows = await googleAdsSearchOnce<{
        customer?: { descriptiveName?: string; currencyCode?: string };
      }>(accessToken, cid, query, loginId);
      const row = rows[0]?.customer;
      if (!row) continue;
      return {
        name: row.descriptiveName?.trim() || `Account ${cid}`,
        currency: row.currencyCode ?? "USD",
        loginCustomerId: loginId,
      };
    } catch {
      /* tenta outro login */
    }
  }

  throw new GoogleAdsApiError(
    await diagnoseGoogleAdsLinkFailure(
      accessToken,
      cid,
      manualLoginCustomerId,
      accessible,
    ),
  );
}

async function probeGoogleAdsSearch(
  accessToken: string,
  customerId: string,
  loginCustomerId?: string,
): Promise<GoogleAdsSearchAttemptFact> {
  try {
    await googleAdsSearchOnce(
      accessToken,
      customerId,
      GOOGLE_PROBE_QUERY,
      loginCustomerId,
    );
    return { loginHeader: loginCustomerId ?? null, ok: true };
  } catch (e) {
    const raw =
      e instanceof GoogleAdsApiError ? (e.raw ?? e.message) : String(e);
    return { loginHeader: loginCustomerId ?? null, ok: false, error: raw };
  }
}

export async function collectGoogleAdsPermissionFacts(
  accessToken: string,
  customerId: string,
  opts?: { loginCustomerId?: string; loginEmail?: string },
): Promise<GoogleAdsPermissionFacts> {
  const cid = customerId.replace(/\D/g, "") || customerId;
  let storedMcc: string | undefined;
  try {
    storedMcc = opts?.loginCustomerId?.trim()
      ? normalizeCustomerId(opts.loginCustomerId)
      : undefined;
  } catch {
    storedMcc = opts?.loginCustomerId?.replace(/\D/g, "") || undefined;
  }

  let accessibleIds: string[] = [];
  let accessibleError: string | undefined;
  try {
    accessibleIds = await fetchAccessibleCustomerIds(accessToken);
  } catch (e) {
    accessibleError =
      e instanceof GoogleAdsApiError ? (e.raw ?? e.message) : String(e);
  }

  let mccClientIds: string[] | null | undefined;
  let mccListError: string | undefined;
  if (storedMcc) {
    try {
      const clients = await listGoogleClientAccountsUnderManager(
        accessToken,
        storedMcc,
      );
      mccClientIds = clients.map((c) => c.id);
    } catch (e) {
      mccClientIds = null;
      mccListError =
        e instanceof GoogleAdsApiError ? (e.raw ?? e.message) : String(e);
    }
  }

  const searchAttempts: GoogleAdsSearchAttemptFact[] = [];
  searchAttempts.push(await probeGoogleAdsSearch(accessToken, cid));
  if (storedMcc && storedMcc !== cid) {
    searchAttempts.push(
      await probeGoogleAdsSearch(accessToken, cid, storedMcc),
    );
  }

  return {
    loginEmail: opts?.loginEmail,
    customerId: cid,
    storedMcc,
    accessibleIds,
    accessibleError,
    mccClientIds,
    mccListError,
    searchAttempts,
  };
}

const googleAdsDiagnosisCache = new Map<
  string,
  { at: number; summary: string }
>();
const DIAGNOSIS_CACHE_MS = 10 * 60 * 1000;

export type GoogleAdsAccountDiagnosis = {
  facts: GoogleAdsPermissionFacts;
  checks: GoogleAdsPermissionCheck[];
  nextStep: string;
  summary: string;
};

export async function diagnoseGoogleAdsAccountAccess(input: {
  refreshToken: string;
  customerId: string;
  loginCustomerId?: string;
  loginEmail?: string;
  force?: boolean;
}): Promise<GoogleAdsAccountDiagnosis> {
  const cacheKey = [
    input.customerId.replace(/\D/g, ""),
    input.loginCustomerId?.replace(/\D/g, "") ?? "",
    input.loginEmail ?? "",
    input.refreshToken.slice(-12),
  ].join(":");
  if (!input.force) {
    const hit = googleAdsDiagnosisCache.get(cacheKey);
    if (hit && Date.now() - hit.at < DIAGNOSIS_CACHE_MS) {
      const facts: GoogleAdsPermissionFacts = {
        loginEmail: input.loginEmail,
        customerId: input.customerId,
        storedMcc: input.loginCustomerId,
        accessibleIds: [],
        searchAttempts: [],
      };
      return {
        facts,
        checks: [],
        nextStep: "",
        summary: hit.summary,
      };
    }
  }

  const accessToken = await refreshGoogleAccessToken(input.refreshToken);
  const facts = await collectGoogleAdsPermissionFacts(accessToken, input.customerId, {
    loginCustomerId: input.loginCustomerId,
    loginEmail: input.loginEmail,
  });
  const interpreted = interpretGoogleAdsPermissionChecks(facts);
  const summary = formatGoogleAdsPermissionChecklist(interpreted, facts);
  googleAdsDiagnosisCache.set(cacheKey, { at: Date.now(), summary });
  return { facts, ...interpreted, summary };
}

/** Mensagem a gravar no sync: diagnóstico completo em erros de permissão/token. */
export async function googleAdsPermissionSyncMessage(input: {
  fallback: string;
  refreshToken: string;
  customerId: string;
  loginCustomerId?: string;
  loginEmail?: string;
}): Promise<string> {
  const fallback =
    rewriteStaleGoogleAdsSyncError(input.fallback) ?? input.fallback;
  if (
    !isGooglePermissionError(input.fallback) &&
    !isGoogleAdsDeveloperTokenTestError(input.fallback)
  ) {
    return fallback;
  }
  try {
    const diagnosis = await diagnoseGoogleAdsAccountAccess({
      refreshToken: input.refreshToken,
      customerId: input.customerId,
      loginCustomerId: input.loginCustomerId,
      loginEmail: input.loginEmail,
    });
    return diagnosis.summary;
  } catch {
    return fallback;
  }
}

async function diagnoseGoogleAdsLinkFailure(
  accessToken: string,
  customerId: string,
  manualLoginCustomerId: string | undefined,
  accessibleIds: string[],
  loginEmail?: string,
): Promise<string> {
  const facts = await collectGoogleAdsPermissionFacts(accessToken, customerId, {
    loginCustomerId: manualLoginCustomerId,
    loginEmail,
  });
  if (!facts.accessibleIds.length && accessibleIds.length) {
    facts.accessibleIds = accessibleIds;
  }
  return formatGoogleAdsPermissionChecklist(
    interpretGoogleAdsPermissionChecks(facts),
    facts,
  );
}

/** Gasto num único dia (segments.date). */
export async function fetchGoogleAdSpendForDay(
  refreshToken: string,
  customerId: string,
  dateKey: string,
  loginCustomerId?: string,
): Promise<{ spend: number; currency: string; loginCustomerId?: string }> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);
  let resolvedLogin = loginCustomerId?.trim() || undefined;
  if (!resolvedLogin) {
    try {
      resolvedLogin = await resolveGoogleLoginCustomerId(
        refreshToken,
        cid,
        loginCustomerId,
      );
    } catch {
      /* tenta na mesma */
    }
  }

  const queries = [
    `SELECT metrics.cost_micros, customer.currency_code FROM customer WHERE segments.date = '${dateKey}'`,
    `SELECT metrics.cost_micros FROM campaign WHERE segments.date = '${dateKey}'`,
  ];

  let lastError: unknown;
  for (const query of queries) {
    try {
      const rows = await googleAdsSearch<{
        metrics?: { costMicros?: string; cost_micros?: string };
        customer?: { currencyCode?: string };
      }>(accessToken, cid, query, resolvedLogin);
      let micros = 0;
      let currency = "EUR";
      for (const row of rows) {
        micros += numFromGoogleMetrics(row?.metrics, "costMicros", "cost_micros");
        if (row?.customer?.currencyCode) currency = row.customer.currencyCode;
      }
      const spend = Number.isFinite(micros) ? micros / 1_000_000 : 0;
      return { spend, currency, loginCustomerId: resolvedLogin };
    } catch (e) {
      lastError = e;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new GoogleAdsApiError(`No permission to read spend on ${cid}.`);
}

export type GoogleAdInsightsDay = {
  spend: number;
  impressions: number;
  clicks: number;
  currency: string;
};

export async function fetchGoogleAdInsightsForDay(
  refreshToken: string,
  customerId: string,
  dateKey: string,
  loginCustomerId?: string,
): Promise<GoogleAdInsightsDay> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const rows = await googleAdsSearch<{
    metrics?: {
      costMicros?: string;
      impressions?: string;
      clicks?: string;
    };
    customer?: { currencyCode?: string };
  }>(
    accessToken,
    customerId,
    `SELECT metrics.cost_micros, metrics.impressions, metrics.clicks, customer.currency_code FROM customer WHERE segments.date = '${dateKey}'`,
    loginCustomerId,
  );
  const row = rows[0];
  const micros = numFromGoogleMetrics(row?.metrics, "costMicros", "cost_micros");
  const spend = Number.isFinite(micros) ? micros / 1_000_000 : 0;
  return {
    spend,
    impressions: numFromGoogleMetrics(row?.metrics, "impressions"),
    clicks: numFromGoogleMetrics(row?.metrics, "clicks"),
    currency: row?.customer?.currencyCode ?? "USD",
  };
}

export type CampaignInsightsRow = {
  campaignId: string;
  campaignName: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  currency: string;
  status?: string;
  statusLabel?: string;
};

type GoogleCampaignStatusRow = {
  campaign?: { id?: string; name?: string; status?: string };
};

function buildGoogleCampaignInsightRows(
  statusRows: GoogleCampaignStatusRow[],
  metricsRows: GoogleCampaignDayRow[],
): CampaignInsightsRow[] {
  const metricsById = new Map<
    string,
    {
      spend: number;
      impressions: number;
      clicks: number;
      conversions: number;
      conversionValue: number;
      currency: string;
    }
  >();
  let currency = "USD";

  for (const row of metricsRows) {
    const id = String(row?.campaign?.id ?? "").trim();
    if (!id) continue;
    if (row?.customer?.currencyCode) currency = row.customer.currencyCode;
    const micros = numFromGoogleMetrics(row?.metrics, "costMicros", "cost_micros");
    const spend = Number.isFinite(micros) ? micros / 1_000_000 : 0;
    const { conversions, conversionValue } = googleConversionsFromMetrics(
      row?.metrics,
    );
    metricsById.set(id, {
      spend,
      impressions: numFromGoogleMetrics(row?.metrics, "impressions") || 0,
      clicks: numFromGoogleMetrics(row?.metrics, "clicks") || 0,
      conversions,
      conversionValue,
      currency: row?.customer?.currencyCode ?? currency,
    });
  }

  const out: CampaignInsightsRow[] = [];
  const seen = new Set<string>();

  for (const row of statusRows) {
    const id = String(row?.campaign?.id ?? "").trim();
    const status = row?.campaign?.status?.trim() || "";
    if (!id) continue;
    if (status !== "ENABLED" && status !== "PAUSED") continue;

    const m = metricsById.get(id);
    if (
      !shouldIncludeCampaignForDay(status, {
        spend: m?.spend,
        impressions: m?.impressions,
        clicks: m?.clicks,
        conversions: m?.conversions,
      })
    ) {
      continue;
    }

    out.push({
      campaignId: id,
      campaignName: row?.campaign?.name?.trim() || `Campanha ${id}`,
      spend: m?.spend ?? 0,
      impressions: m?.impressions ?? 0,
      clicks: m?.clicks ?? 0,
      conversions: m?.conversions ?? 0,
      conversionValue: m?.conversionValue ?? 0,
      currency: m?.currency ?? currency,
      status,
      statusLabel: formatCampaignStatusLabel(status),
    });
    seen.add(id);
  }

  for (const [id, m] of metricsById) {
    if (seen.has(id)) continue;
    out.push({
      campaignId: id,
      campaignName: `Campanha ${id}`,
      spend: m.spend,
      impressions: m.impressions,
      clicks: m.clicks,
      conversions: m.conversions,
      conversionValue: m.conversionValue,
      currency: m.currency,
      status: "ENABLED",
      statusLabel: "Active",
    });
  }

  return out;
}

/** Insights por campanha num dia (activas sempre; pausadas só com actividade no dia). */
export async function fetchGoogleCampaignInsightsForDay(
  refreshToken: string,
  customerId: string,
  dateKey: string,
  loginCustomerId?: string,
): Promise<CampaignInsightsRow[]> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);

  const statusRows = await googleAdsSearch<GoogleCampaignStatusRow>(
    accessToken,
    cid,
    `SELECT campaign.id, campaign.name, campaign.status FROM campaign WHERE campaign.status IN ('ENABLED', 'PAUSED')`,
    loginCustomerId,
  );

  const metricsRows = await fetchGoogleCampaignDayRows(
    accessToken,
    cid,
    dateKey,
    loginCustomerId,
    false,
  );

  return buildGoogleCampaignInsightRows(statusRows, metricsRows);
}

/** Campanhas activas/pausadas com métricas de hoje. */
export async function fetchGoogleLiveCampaigns(
  refreshToken: string,
  customerId: string,
  dateKey: string,
  loginCustomerId?: string,
): Promise<LiveCampaignRow[]> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);

  const statusRows = await googleAdsSearch<GoogleCampaignStatusRow>(
    accessToken,
    cid,
    `SELECT campaign.id, campaign.name, campaign.status FROM campaign WHERE campaign.status IN ('ENABLED', 'PAUSED')`,
    loginCustomerId,
  );

  const metricsRows = await fetchGoogleCampaignDayRows(
    accessToken,
    cid,
    dateKey,
    loginCustomerId,
    false,
  );

  const insightRows = buildGoogleCampaignInsightRows(statusRows, metricsRows);

  return insightRows
    .map((r) => ({
      campaignId: r.campaignId,
      campaignName: r.campaignName,
      platform: "google" as const,
      platformLabel: "Google",
      adAccountId: cid,
      adAccountName: cid,
      status: r.status ?? "ENABLED",
      statusLabel: r.statusLabel ?? "Active",
      spend: r.spend,
      impressions: r.impressions,
      clicks: r.clicks,
      conversions: r.conversions,
      conversionValue: r.conversionValue,
      currency: r.currency,
      roas: roasFromCampaign(r.spend, r.conversionValue),
      ...metricsFromCampaignTotals(r.spend, r.impressions, r.clicks),
    }))
    .sort((a, b) => b.spend - a.spend);
}

export type CampaignLandingUrlsRow = {
  campaignId: string;
  campaignName: string;
  landingUrls: string[];
};

/**
 * URLs de destino por campanha — agrega todas as fontes disponíveis:
 * - ads clássicos: final_urls + final_mobile_urls
 * - Performance Max: asset_group.final_urls
 * - landing_page_view: URLs reais com cliques (Shopping/DSA/PMax/product)
 * Cada fonte falha de forma independente (não zera as outras).
 */
export async function fetchGoogleCampaignLandingUrls(
  refreshToken: string,
  customerId: string,
  loginCustomerId?: string,
): Promise<CampaignLandingUrlsRow[]> {
  const accessToken = await refreshGoogleAccessToken(refreshToken);
  const cid = normalizeCustomerId(customerId);

  const byCampaign = new Map<
    string,
    { name: string; urls: Set<string> }
  >();

  const addUrls = (
    campaignId: string,
    campaignName: string,
    urls: Array<string | null | undefined>,
  ) => {
    const id = String(campaignId ?? "").trim();
    if (!id) return;
    let entry = byCampaign.get(id);
    if (!entry) {
      entry = {
        name: campaignName.trim() || `Campanha ${id}`,
        urls: new Set(),
      };
      byCampaign.set(id, entry);
    } else if (campaignName.trim()) {
      entry.name = campaignName.trim();
    }
    for (const u of urls) {
      if (typeof u === "string" && u.trim()) entry.urls.add(u.trim());
    }
  };

  type AdUrlRow = {
    campaign?: { id?: string; name?: string };
    adGroupAd?: {
      ad?: {
        finalUrls?: string[];
        finalMobileUrls?: string[];
        trackingUrlTemplate?: string | null;
      };
    };
  };

  try {
    const rows = await googleAdsSearch<AdUrlRow>(
      accessToken,
      cid,
      `SELECT campaign.id, campaign.name, ad_group_ad.ad.final_urls, ad_group_ad.ad.final_mobile_urls ` +
        `FROM ad_group_ad ` +
        `WHERE campaign.status != 'REMOVED'`,
      loginCustomerId,
    );
    for (const row of rows) {
      const ad = row.adGroupAd?.ad;
      addUrls(String(row.campaign?.id ?? ""), row.campaign?.name ?? "", [
        ...(ad?.finalUrls ?? []),
        ...(ad?.finalMobileUrls ?? []),
      ]);
    }
  } catch {
    /* ads clássicos — continua com outras fontes */
  }

  type AssetGroupRow = {
    campaign?: { id?: string; name?: string };
    assetGroup?: { finalUrls?: string[]; finalMobileUrls?: string[] };
  };
  try {
    const rows = await googleAdsSearch<AssetGroupRow>(
      accessToken,
      cid,
      `SELECT campaign.id, campaign.name, asset_group.final_urls, asset_group.final_mobile_urls ` +
        `FROM asset_group ` +
        `WHERE campaign.status != 'REMOVED'`,
      loginCustomerId,
    );
    for (const row of rows) {
      const ag = row.assetGroup;
      addUrls(String(row.campaign?.id ?? ""), row.campaign?.name ?? "", [
        ...(ag?.finalUrls ?? []),
        ...(ag?.finalMobileUrls ?? []),
      ]);
    }
  } catch {
    /* PMax opcional */
  }

  // URLs reais com tráfego — cobre Shopping, DSA, PMax product pages, etc.
  type LandingPageRow = {
    campaign?: { id?: string; name?: string };
    landingPageView?: { unexpandedFinalUrl?: string };
  };
  try {
    const rows = await googleAdsSearch<LandingPageRow>(
      accessToken,
      cid,
      `SELECT campaign.id, campaign.name, landing_page_view.unexpanded_final_url ` +
        `FROM landing_page_view ` +
        `WHERE segments.date DURING LAST_30_DAYS AND campaign.status != 'REMOVED'`,
      loginCustomerId,
    );
    for (const row of rows) {
      addUrls(String(row.campaign?.id ?? ""), row.campaign?.name ?? "", [
        row.landingPageView?.unexpandedFinalUrl,
      ]);
    }
  } catch {
    /* landing_page_view pode exigir scope/métricas */
  }

  type ExpandedLandingRow = {
    campaign?: { id?: string; name?: string };
    expandedLandingPageView?: { expandedFinalUrl?: string };
  };
  try {
    const rows = await googleAdsSearch<ExpandedLandingRow>(
      accessToken,
      cid,
      `SELECT campaign.id, campaign.name, expanded_landing_page_view.expanded_final_url ` +
        `FROM expanded_landing_page_view ` +
        `WHERE segments.date DURING LAST_30_DAYS AND campaign.status != 'REMOVED'`,
      loginCustomerId,
    );
    for (const row of rows) {
      addUrls(String(row.campaign?.id ?? ""), row.campaign?.name ?? "", [
        row.expandedLandingPageView?.expandedFinalUrl,
      ]);
    }
  } catch {
    /* expanded opcional */
  }

  return [...byCampaign.entries()].map(([campaignId, v]) => ({
    campaignId,
    campaignName: v.name,
    landingUrls: [...v.urls],
  }));
}


