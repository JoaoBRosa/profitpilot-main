"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  createAdAccount,
  credentialTokenForPlatform,
  decryptAdCredentials,
  googleLoginCustomerIdFromCreds,
  markAdAccountSync,
  softDeleteAdAccount,
  updateAdAccountApiFees,
  type AdAccountCredentials,
} from "@/lib/ad-accounts";
import { AD_PLATFORMS, type AdPlatform } from "@/lib/ad-spend-platforms";
import { GOOGLE_ADS_API_ENABLED } from "@/lib/ad-api-policy";
import { assertStoreAccess, findStoreForUser } from "@/lib/store-scope";
import { syncAdAccountsSpendForStore } from "@/lib/ad-api-sync";
import {
  listMetaAdAccounts,
  MetaApiError,
  verifyMetaAdAccountAccess,
  type MetaAdAccountOption,
} from "@/lib/meta-ads";
import {
  GoogleAdsApiError,
  googleAdsServerConfigStatus,
  diagnoseGoogleAdsAccountAccess,
  discoverGoogleAdAccounts,
  resolveGoogleCustomerIdLocal,
  resolveGoogleLoginCustomerId,
  tryNormalizeCustomerId,
  verifyGoogleAdAccountAccess,
  type GoogleAdAccountOption,
} from "@/lib/google-ads";
import {
  listTiktokAdvertisers,
  TiktokAdsApiError,
  verifyTiktokAdvertiserAccess,
  type TiktokAdvertiserOption,
} from "@/lib/tiktok-ads";
import {
  adOAuthLoginEmailCookie,
  adOAuthTokenCookie,
  legacyOAuthTokenCookie,
} from "@/lib/ad-oauth";
import {
  getWorkspaceGoogleRefreshToken,
  saveWorkspaceGoogleCredentialManual,
  upsertWorkspaceGoogleCredential,
} from "@/lib/ad-platform-credentials";

export type AdAccountActionState = { ok?: boolean; error?: string };

export type AdOAuthPending = {
  token: string;
  loginEmail?: string;
};

export type AdAccountsDiscoverState = {
  platform?: AdPlatform;
  meta?: MetaAdAccountOption[];
  google?: GoogleAdAccountOption[];
  googleHint?: string;
  tiktok?: TiktokAdvertiserOption[];
  error?: string;
};

const ROLES_EDIT = ["owner", "admin", "editor"];

const addSchema = z
  .object({
    platform: z.enum(AD_PLATFORMS),
    externalAccountId: z.string().trim().min(3).max(64),
    accountName: z.string().trim().max(120).optional(),
    accessToken: z.string().trim().optional(),
    refreshToken: z.string().trim().optional(),
    allocation: z.coerce.number().min(1).max(100).optional(),
    apiExtraFeeFixed: z.coerce.number().min(0).optional(),
    apiAgencyFeePercent: z.coerce.number().min(0).max(100).optional(),
    linkedLoginEmail: z.string().trim().max(200).optional(),
    googleCredentialId: z.string().trim().optional(),
    googleLoginCustomerId: z.string().trim().max(32).optional(),
    /** Token Meta só no cookie httpOnly — nunca no browser. */
    metaOAuthPending: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.platform === "google") {
      const hasCredential =
        Boolean(data.googleCredentialId?.trim()) &&
        mongoose.isValidObjectId(data.googleCredentialId);
      const hasToken = Boolean(data.refreshToken && data.refreshToken.length >= 10);
      if (!hasCredential && !hasToken) {
        ctx.addIssue({
          code: "custom",
          message: "Pick a workspace Google login or enter a refresh token.",
          path: ["refreshToken"],
        });
      }
    } else if (data.platform === "meta" && data.metaOAuthPending) {
      /* token lido do cookie no servidor */
    } else if (!data.accessToken || data.accessToken.length < 10) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid access token.",
        path: ["accessToken"],
      });
    }
  });

async function verifyPlatformAccount(
  platform: AdPlatform,
  externalAccountId: string,
  accessToken?: string,
  refreshToken?: string,
  googleLoginCustomerId?: string,
): Promise<{
  name: string;
  currency: string;
  externalAccountId?: string;
  loginCustomerId?: string;
}> {
  switch (platform) {
    case "meta":
      return verifyMetaAdAccountAccess(accessToken!, externalAccountId);
    case "google":
      if (!googleAdsServerConfigStatus().apiReady) {
        const local = resolveGoogleCustomerIdLocal(externalAccountId);
        return {
          name: local.name,
          currency: "EUR",
          externalAccountId: local.id,
        };
      }
      try {
        return await verifyGoogleAdAccountAccess(
          refreshToken!,
          externalAccountId,
          googleLoginCustomerId,
        );
      } catch {
        /**
         * Search pode falhar (MCC, permissões) mesmo quando listAccessibleCustomers
         * já devolveu o ID. Connect na mesma — o sync reporta o erro na conta.
         */
        const local = resolveGoogleCustomerIdLocal(externalAccountId);
        let loginCustomerId = googleLoginCustomerId?.trim() || undefined;
        try {
          loginCustomerId =
            (await resolveGoogleLoginCustomerId(
              refreshToken!,
              externalAccountId,
              googleLoginCustomerId,
            )) ?? loginCustomerId;
        } catch {
          /* ignora */
        }
        return {
          name: local.name,
          currency: "EUR",
          externalAccountId: local.id,
          loginCustomerId,
        };
      }
    case "tiktok":
      return verifyTiktokAdvertiserAccess(accessToken!, externalAccountId);
    default:
      throw new Error("Invalid platform.");
  }
}

export async function addAdAccountAction(
  _prev: AdAccountActionState,
  formData: FormData,
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to edit." };
  }

  const storeId = String(formData.get("storeId") ?? "").trim();
  if (!mongoose.isValidObjectId(storeId)) {
    return { error: "Invalid store." };
  }
  assertStoreAccess(user.storeAccess, storeId);

  const parsed = addSchema.safeParse({
    platform: formData.get("platform"),
    externalAccountId: formData.get("externalAccountId"),
    accountName: formData.get("accountName") || undefined,
    accessToken: formData.get("accessToken") || undefined,
    refreshToken: formData.get("refreshToken") || undefined,
    allocation: formData.get("allocation") || 100,
    apiExtraFeeFixed: formData.get("apiExtraFeeFixed") || 0,
    apiAgencyFeePercent: formData.get("apiAgencyFeePercent") || 0,
    linkedLoginEmail: formData.get("linkedLoginEmail") || undefined,
    googleCredentialId: formData.get("googleCredentialId") || undefined,
    googleLoginCustomerId: formData.get("googleLoginCustomerId") || undefined,
    metaOAuthPending: formData.get("metaOAuthPending") === "1",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid data." };
  }
  if (parsed.data.platform === "google" && !GOOGLE_ADS_API_ENABLED) {
    return {
      error: "The Google Ads connection is off — ad spend is manual.",
    };
  }

  await connectToDatabase();
  const store = await findStoreForUser(user, storeId, "_id");
  if (!store) return { error: "Store not found." };

  const {
    platform,
    externalAccountId,
    accountName,
    accessToken,
    refreshToken,
    allocation,
    apiExtraFeeFixed,
    apiAgencyFeePercent,
    linkedLoginEmail,
    googleCredentialId,
    googleLoginCustomerId,
    metaOAuthPending,
  } = parsed.data;

  let refreshTokenResolved = refreshToken?.trim() ?? "";
  let linkedEmailResolved = linkedLoginEmail ?? "";
  let accessTokenResolved = accessToken?.trim() ?? "";

  if (platform === "meta" && metaOAuthPending) {
    const pending = await peekOAuthToken("meta", storeId);
    if (!pending?.token) {
      return { error: "Meta OAuth session expired — authorize again." };
    }
    accessTokenResolved = pending.token;
    if (pending.loginEmail) linkedEmailResolved = pending.loginEmail;
  }

  if (platform === "google" && googleCredentialId) {
    const cred = await getWorkspaceGoogleRefreshToken(
      user.workspaceId,
      googleCredentialId,
    );
    if (!cred) {
      return { error: "Workspace Google login not found." };
    }
    refreshTokenResolved = cred.refreshToken;
    if (!linkedEmailResolved) linkedEmailResolved = cred.loginEmail;
  }

  const replaceOther =
    String(formData.get("replacePlatformAccount") ?? "") === "true";

  try {
    const verified = await verifyPlatformAccount(
      platform,
      externalAccountId,
      accessTokenResolved || undefined,
      platform === "google" ? refreshTokenResolved : refreshToken,
      googleLoginCustomerId,
    );
    const externalIdResolved =
      verified.externalAccountId ?? externalAccountId.trim();
    const mccSaved =
      verified.loginCustomerId ||
      tryNormalizeCustomerId(googleLoginCustomerId);
    const credentials =
      platform === "google"
        ? {
            refreshToken: refreshTokenResolved,
            ...(mccSaved ? { loginCustomerId: mccSaved } : {}),
          }
        : { accessToken: accessTokenResolved };

    await createAdAccount({
      workspaceId: new mongoose.Types.ObjectId(user.workspaceId),
      storeId: store._id,
      platform,
      externalAccountId: externalIdResolved,
      accountName: accountName || verified.name,
      credentials,
      allocation,
      apiExtraFeeFixed: apiExtraFeeFixed ?? 0,
      apiAgencyFeePercent: apiAgencyFeePercent ?? 0,
      linkedLoginEmail: linkedEmailResolved,
      replaceOtherOnPlatform: replaceOther,
    });
    if (platform === "meta" && metaOAuthPending) {
      await clearOAuthToken("meta", storeId);
    }
    try {
      await syncAdAccountsSpendForStore(storeId);
    } catch {
      /* lastSyncError fica na conta */
    }
    try {
      const { syncMissingAdMetricsForStore } = await import(
        "@/lib/ad-metrics-backfill"
      );
      await syncMissingAdMetricsForStore(storeId, {
        maxDays: 90,
        batchSize: 5,
      });
    } catch {
      /* o cron continua os missing days */
    }
    revalidatePath("/anuncios");
    revalidatePath("/definicoes");
    return { ok: true };
  } catch (e) {
    const msg =
      e instanceof MetaApiError ||
      e instanceof GoogleAdsApiError ||
      e instanceof TiktokAdsApiError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Couldn’t save.";
    if (msg.includes("duplicate key")) {
      return { error: "This account is already linked to this store." };
    }
    return { error: msg };
  }
}

/** Lista contas Google Ads com um login já guardado no workspace. */
export async function discoverGoogleCredentialAction(
  credentialId: string,
  managerCustomerId?: string,
): Promise<AdAccountsDiscoverState> {
  if (!GOOGLE_ADS_API_ENABLED) {
    return {
      error: "The Google Ads connection is off — ad spend is manual.",
    };
  }
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }
  const cred = await getWorkspaceGoogleRefreshToken(
    user.workspaceId,
    credentialId,
  );
  if (!cred) return { error: "Google login not found." };

  try {
    if (!googleAdsServerConfigStatus().apiReady) {
      return {
        error:
          "Automatic search unavailable — GOOGLE_ADS_DEVELOPER_TOKEN is missing on Vercel. Use “Manual Customer ID” with the account ID (e.g. 962-828-5107).",
      };
    }
    const discovered = await discoverGoogleAdAccounts(cred.refreshToken, {
      managerCustomerIds: managerCustomerId ? [managerCustomerId] : [],
    });
    if (!discovered.accounts.length) {
      return {
        error:
          "No Google Ads accounts listed for this Gmail — confirm it is the one that accepted the invite, or use a manual Customer ID.",
      };
    }
    return {
      platform: "google",
      google: discovered.accounts,
      googleHint: discovered.hint,
    };
  } catch (e) {
    const msg =
      e instanceof GoogleAdsApiError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Couldn’t list accounts.";
    const withEmail = cred.loginEmail ? `${msg} (Gmail usado: ${cred.loginEmail})` : msg;
    return { error: withEmail };
  }
}

export async function saveWorkspaceGoogleLoginAction(
  _prev: AdAccountActionState,
  formData: FormData,
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const loginEmail = String(formData.get("loginEmail") ?? "").trim();
  const refreshToken = String(formData.get("refreshToken") ?? "").trim();
  if (!loginEmail || !refreshToken) {
    return { error: "Email and refresh token are required." };
  }

  try {
    await saveWorkspaceGoogleCredentialManual(
      user.workspaceId,
      loginEmail,
      refreshToken,
    );
    revalidatePath("/anuncios");
    revalidatePath("/definicoes");
    return { ok: true };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Couldn’t save.",
    };
  }
}

/** Lista contas acessíveis com o token (passo 1 do assistente). */
export async function discoverAdAccountsAction(
  platform: AdPlatform,
  token: string,
): Promise<AdAccountsDiscoverState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const trimmed = token.trim();
  if (trimmed.length < 10) {
    return { error: "Enter a valid token." };
  }

  try {
    if (platform === "meta") {
      const accounts = await listMetaAdAccounts(trimmed);
      if (!accounts.length) {
        return {
          error:
            "No Meta ad account found. Confirm ads_read, that the invite was accepted, and that the token belongs to the user who received access (or a System User with permission).",
        };
      }
      return { platform, meta: accounts };
    }
    if (platform === "google") {
      if (!googleAdsServerConfigStatus().apiReady) {
        return {
          error:
            "Automatic search unavailable — GOOGLE_ADS_DEVELOPER_TOKEN is missing on Vercel. Use “Manual Customer ID” with the account ID (e.g. 962-828-5107).",
        };
      }
      const discovered = await discoverGoogleAdAccounts(trimmed);
      if (!discovered.accounts.length) {
        return {
          error:
            "No Google Ads accounts listed for this Gmail — confirm it is the one that accepted the invite, or use a manual Customer ID.",
        };
      }
      return {
        platform,
        google: discovered.accounts,
        googleHint: discovered.hint,
      };
    }
    const accounts = await listTiktokAdvertisers(trimmed);
    if (!accounts.length) {
      return { error: "No TikTok advertiser found with this token." };
    }
    return { platform: "tiktok", tiktok: accounts };
  } catch (e) {
    const msg =
      e instanceof MetaApiError ||
      e instanceof GoogleAdsApiError ||
      e instanceof TiktokAdsApiError
        ? e.message
        : e instanceof Error
          ? e.message
          : "Couldn’t list accounts.";
    return { error: msg };
  }
}

/** @deprecated usar discoverAdAccountsAction */
export async function listMetaAdAccountsAction(
  accessToken: string,
): Promise<{ accounts?: MetaAdAccountOption[]; error?: string }> {
  const res = await discoverAdAccountsAction("meta", accessToken);
  return { accounts: res.meta, error: res.error };
}

export async function deleteAdAccountAction(
  _prev: AdAccountActionState,
  formData: FormData,
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const accountId = String(formData.get("accountId") ?? "").trim();
  if (!accountId) return { error: "Account is missing." };

  const ok = await softDeleteAdAccount(user.workspaceId, accountId);
  if (!ok) return { error: "Account not found." };
  revalidatePath("/anuncios");
  revalidatePath("/definicoes");
  return { ok: true };
}

/** Corre os 4 pontos (Gmail, token, MCC, Customer ID) contra a API e grava o resultado na conta. */
export async function diagnoseGoogleAdAccountAction(
  accountId: string,
): Promise<{ ok?: boolean; error?: string; summary?: string }> {
  if (!GOOGLE_ADS_API_ENABLED) {
    return {
      error: "The Google Ads connection is off — ad spend is manual.",
    };
  }
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }
  if (!mongoose.isValidObjectId(accountId)) return { error: "Invalid account." };

  await connectToDatabase();
  const { AdAccount } = await import("@/models/AdAccount");
  const acc = await AdAccount.findOne({
    _id: accountId,
    workspaceId: user.workspaceId,
    deletedAt: null,
    platform: "google",
  }).lean();
  if (!acc) return { error: "Google Ads account not found." };

  try {
    const creds = decryptAdCredentials<AdAccountCredentials>(acc.credentials);
    const diagnosis = await diagnoseGoogleAdsAccountAccess({
      refreshToken: credentialTokenForPlatform("google", creds),
      customerId: acc.externalAccountId,
      loginCustomerId: googleLoginCustomerIdFromCreds(creds),
      loginEmail: acc.linkedLoginEmail ?? undefined,
      force: true,
    });
    const searchOk = diagnosis.facts.searchAttempts.some((a) => a.ok);
    await markAdAccountSync(acc._id, searchOk, searchOk ? null : diagnosis.summary);
    revalidatePath("/anuncios");
    return { ok: true, summary: diagnosis.summary };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Diagnosis failed.";
    return { error: msg };
  }
}

export async function deleteWorkspaceGoogleLoginAction(
  _prev: AdAccountActionState,
  formData: FormData,
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const credentialId = String(formData.get("credentialId") ?? "").trim();
  if (!credentialId) return { error: "Login is missing." };

  const { softDeleteWorkspaceCredential } = await import(
    "@/lib/ad-platform-credentials"
  );
  const ok = await softDeleteWorkspaceCredential(
    user.workspaceId,
    credentialId,
    "google",
  );
  if (!ok) return { error: "Gmail not found." };
  revalidatePath("/anuncios");
  revalidatePath("/definicoes");
  return { ok: true };
}

/**
 * Sync: hoje + ontem se aberto + lote dos buracos mais antigos (6 dias).
 */
export async function syncAdAccountsNowAction(
  storeId: string,
  options?: { fullBackfill?: boolean },
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  const store = await findStoreForUser(user, storeId, "_id");
  if (!store) return { error: "Store not found or no access." };
  try {
    if (options?.fullBackfill) {
      const { syncMissingAdMetricsForStore } = await import(
        "@/lib/ad-metrics-backfill"
      );
      await syncMissingAdMetricsForStore(storeId, {
        force: true,
        maxDays: 90,
        batchSize: 8,
      });
    } else {
      const { syncAdAccountsSpendForStore } = await import("@/lib/ad-api-sync");
      const { yesterdayDateKey, isApiSpendDayClosed } = await import(
        "@/lib/ad-spend-complete"
      );
      const { dateKeyInTimezone, normalizeStoreTimezone } = await import(
        "@/lib/store-timezone"
      );
      const { Store } = await import("@/models/Store");
      const { ManualAdSpend } = await import("@/models/ManualAdSpend");

      const storeDoc = await Store.findById(storeId).select("ianaTimezone").lean();
      const tz = normalizeStoreTimezone(storeDoc?.ianaTimezone);
      const today = dateKeyInTimezone(new Date(), tz);
      const yesterday = yesterdayDateKey(today);

      const yesterdayDoc = await ManualAdSpend.findOne({
        storeId: store._id,
        dateKey: yesterday,
      })
        .select("dateKey source amount updatedAt")
        .lean();
      
      const yesterdayClosed = isApiSpendDayClosed(
        yesterdayDoc
          ? {
              dateKey: yesterday,
              source: yesterdayDoc.source as string | undefined,
              amount: yesterdayDoc.amount,
              updatedAt: yesterdayDoc.updatedAt,
            }
          : null,
        today,
        tz,
      );
      
      // Sync hoje (sempre) + ontem (só se ainda não fechado)
      const promises: Promise<unknown>[] = [
        syncAdAccountsSpendForStore(storeId, {
          dateKey: today,
          campaignDateKeys: [today],
        }),
      ];
      
      if (!yesterdayClosed) {
        promises.push(
          syncAdAccountsSpendForStore(storeId, {
            dateKey: yesterday,
            campaignDateKeys: [yesterday],
            forceOverwrite: Boolean(yesterdayDoc),
            skipDailyNote: true,
          }),
        );
      }
      
      await Promise.all(promises);

      const { syncMissingAdMetricsForStore } = await import(
        "@/lib/ad-metrics-backfill"
      );
      await syncMissingAdMetricsForStore(storeId, {
        maxDays: 90,
        batchSize: 6,
      });
    }
    revalidatePath("/anuncios");
    revalidatePath("/definicoes");
    return { ok: true };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to sync ads.",
    };
  }
}

const META_OAUTH_COOKIE = legacyOAuthTokenCookie("meta");
const GOOGLE_OAUTH_COOKIE = legacyOAuthTokenCookie("google");

/** Lê token OAuth do cookie httpOnly (não devolve ao cliente). */
async function peekOAuthToken(
  platform: "meta" | "google",
  storeId: string,
): Promise<{ token: string; loginEmail?: string } | null> {
  if (!mongoose.isValidObjectId(storeId)) return null;
  const jar = await cookies();
  const scopedCookie = adOAuthTokenCookie(platform, storeId);
  let token = jar.get(scopedCookie)?.value ?? null;
  if (!token) {
    const legacy =
      platform === "meta" ? META_OAUTH_COOKIE : GOOGLE_OAUTH_COOKIE;
    token = jar.get(legacy)?.value ?? null;
  }
  if (!token) return null;
  const emailCookie = adOAuthLoginEmailCookie(platform, storeId);
  const loginEmail = jar.get(emailCookie)?.value?.trim() || undefined;
  return { token, loginEmail };
}

async function clearOAuthToken(
  platform: "meta" | "google",
  storeId: string,
): Promise<void> {
  const jar = await cookies();
  jar.delete(adOAuthTokenCookie(platform, storeId));
  jar.delete(adOAuthLoginEmailCookie(platform, storeId));
  jar.delete(
    platform === "meta" ? META_OAUTH_COOKIE : GOOGLE_OAUTH_COOKIE,
  );
}

/**
 * Lista contas Meta com o token OAuth pendente (cookie httpOnly).
 * O access token nunca é enviado ao browser.
 */
export async function discoverMetaFromOAuthAction(
  storeId: string,
): Promise<AdAccountsDiscoverState & { loginEmail?: string }> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }
  if (!mongoose.isValidObjectId(storeId)) {
    return { error: "Invalid store." };
  }
  const store = await findStoreForUser(user, storeId, "_id");
  if (!store) return { error: "Store not found or no access." };

  const pending = await peekOAuthToken("meta", storeId);
  if (!pending?.token) {
    return { error: "No Meta OAuth token — authorize again." };
  }

  try {
    const meta = await listMetaAdAccounts(pending.token);
    return {
      platform: "meta",
      meta,
      loginEmail: pending.loginEmail,
    };
  } catch (e) {
    return {
      error:
        e instanceof MetaApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Failed to list Meta accounts.",
    };
  }
}

async function consumeOAuthPending(
  platform: "meta" | "google",
  storeId: string,
): Promise<AdOAuthPending | null> {
  if (!mongoose.isValidObjectId(storeId)) return null;

  const user = await getCurrentUser();
  if (!user?.workspaceId) return null;
  const store = await findStoreForUser(user, storeId, "_id");
  if (!store) return null;

  const pending = await peekOAuthToken(platform, storeId);
  if (!pending?.token) return null;

  if (platform === "google" && pending.loginEmail) {
    try {
      await upsertWorkspaceGoogleCredential(
        user.workspaceId,
        pending.loginEmail,
        pending.token,
      );
    } catch {
      /* cookie ainda serve nesta sessão */
    }
  }

  // Meta: não devolver o token ao cliente — usar discoverMetaFromOAuthAction.
  if (platform === "meta") {
    return { token: "", loginEmail: pending.loginEmail };
  }

  await clearOAuthToken(platform, storeId);
  return { token: pending.token, loginEmail: pending.loginEmail };
}

/** @deprecated Preferir discoverMetaFromOAuthAction (token não sai do servidor). */
export async function consumeMetaOAuthTokenAction(
  storeId: string,
): Promise<AdOAuthPending | null> {
  const pending = await peekOAuthToken("meta", storeId);
  if (!pending) return null;
  return { token: "", loginEmail: pending.loginEmail };
}

/** Lê refresh token Google guardado após OAuth desta loja (consumido uma vez). */
export async function consumeGoogleOAuthTokenAction(
  storeId: string,
): Promise<AdOAuthPending | null> {
  return consumeOAuthPending("google", storeId);
}

export async function updateAdAccountFeesAction(
  _prev: AdAccountActionState,
  formData: FormData,
): Promise<AdAccountActionState> {
  const user = await getCurrentUser();
  if (!user?.workspaceId) return { error: "Invalid session." };
  if (!ROLES_EDIT.includes(user.role)) {
    return { error: "You don’t have permission." };
  }

  const accountId = String(formData.get("accountId") ?? "").trim();
  const apiExtraFeeFixed = Number(formData.get("apiExtraFeeFixed") ?? 0);
  const apiAgencyFeePercent = Number(formData.get("apiAgencyFeePercent") ?? 0);

  if (!accountId) return { error: "Account is missing." };
  if (apiExtraFeeFixed < 0 || apiAgencyFeePercent < 0 || apiAgencyFeePercent > 100) {
    return { error: "Invalid fees." };
  }

  const ok = await updateAdAccountApiFees(user.workspaceId, accountId, {
    apiExtraFeeFixed,
    apiAgencyFeePercent,
  });
  if (!ok) return { error: "Account not found." };

  revalidatePath("/anuncios");
  return { ok: true };
}
