"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { getCurrentUser, listManageableWorkspaces } from "@/lib/auth";
import { Membership } from "@/models/Membership";
import { encrypt } from "@/lib/crypto";
import {
  isMyshopifyDomain,
  normalizeDisplayUrl,
} from "@/lib/store-display";
import {
  testShopifyConnection,
  normalizeShopDomain,
  getClientCredentialsToken,
} from "@/lib/shopify";
import {
  formatMissingScopesMessage,
  missingShopifyScopes,
  parseShopifyScopeList,
} from "@/lib/shopify-scopes";
import { syncStore } from "@/lib/shopify-sync";
import { Store } from "@/models/Store";
import { findStoreForUser } from "@/lib/store-scope";
import {
  COGS_MODES,
  defaultCogsInputCurrency,
  defaultCogsMode,
  isCogsInputCurrency,
  isCogsMode,
} from "@/lib/cogs-modes";
import { isValidCogsPercent } from "@/lib/cogs-percent";
import { defaultEuFeeSchedule } from "@/lib/eu-fee-schedule";
import { normalizeFeeConfig, type FeeScheduleEntry } from "@/lib/fee-schedule";
import { dateKeyInTimezone, normalizeStoreTimezone } from "@/lib/store-timezone";
import { parseDateInput } from "@/lib/period";
import { parseLocaleNumber, zLocaleNumber } from "@/lib/parse-number";

export type AddStoreState = { error?: string };
export type SyncState = { ok?: boolean; message?: string; error?: string };

const ROLES_THAT_CAN_EDIT = ["owner", "admin", "editor"];

const schema = z.object({
  name: z.string().trim().min(1, "Give the store a name."),
  shopDomain: z
    .string()
    .trim()
    .min(1, "Enter the .myshopify.com domain.")
    .refine(isMyshopifyDomain, "It must be a .myshopify.com domain."),
  displayUrl: z
    .string()
    .trim()
    .min(1, "Enter the store’s public URL (e.g. mystore.com).")
    .refine(
      (v) => !isMyshopifyDomain(v),
      "Use the public domain (.com), not .myshopify.com.",
    ),
  clientId: z.string().trim().min(1, "Paste the Client ID."),
  clientSecret: z.string().trim().min(1, "Paste the Client secret."),
  importStartDate: z
    .string()
    .trim()
    .min(1, "Enter from which day you want to import data."),
  processingPercent: zLocaleNumber(z.number().min(0).max(100)),
  processingFixed: zLocaleNumber(z.number().min(0)),
  transactionFeePercent: zLocaleNumber(z.number().min(0).max(100)),
  workspaceId: z.string().trim().optional(),
  cogsMode: z.enum(COGS_MODES).optional(),
  cogsPercent: z.preprocess(
    (v) => {
      if (v === "" || v === null || v === undefined) return null;
      return parseLocaleNumber(v);
    },
    z.number().min(0).max(100).nullable(),
  ),
  profitSharePercent: z.preprocess(
    (v) => {
      if (v === "" || v === null || v === undefined) return 100;
      return parseLocaleNumber(v) ?? 100;
    },
    z.number().min(0).max(100),
  ),
  cogsInputCurrency: z.enum(["EUR", "USD"]).optional(),
  /** `workspace` = sem saldo inicial (usa lucro/caixa do workspace). `own` = banca própria. */
  bankrollMode: z.enum(["workspace", "own"]).optional(),
  startingBalance: zLocaleNumber(z.number().min(0)).optional(),
  startingBalanceDate: z.string().trim().optional(),
  freeShipping: z.boolean().optional(),
  cogsPercentIncludesEuFee: z.boolean().optional(),
});

export async function addStoreAction(
  _prev: AddStoreState,
  formData: FormData,
): Promise<AddStoreState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_THAT_CAN_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to add stores." };
  }

  const parsed = schema.safeParse({
    name: formData.get("name"),
    shopDomain: formData.get("shopDomain"),
    displayUrl: formData.get("displayUrl"),
    clientId: formData.get("clientId"),
    clientSecret: formData.get("clientSecret"),
    importStartDate: formData.get("importStartDate") ?? "",
    processingPercent: formData.get("processingPercent"),
    processingFixed: formData.get("processingFixed"),
    transactionFeePercent: formData.get("transactionFeePercent"),
    workspaceId: formData.get("workspaceId") ?? "",
    cogsMode: String(formData.get("cogsMode") ?? ""),
    cogsPercent: formData.get("cogsPercent") ?? "",
    profitSharePercent: formData.get("profitSharePercent") ?? "100",
    cogsPercentIncludesEuFee: formData.get("cogsPercentIncludesEuFee") === "on",
    cogsInputCurrency: String(formData.get("cogsInputCurrency") ?? ""),
    bankrollMode: String(formData.get("bankrollMode") ?? "workspace"),
    startingBalance: formData.get("startingBalance") ?? "0",
    startingBalanceDate: String(formData.get("startingBalanceDate") ?? ""),
    freeShipping: formData.get("freeShipping") === "on",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid data." };
  }

  const {
    name,
    shopDomain,
    displayUrl,
    clientId,
    clientSecret,
    importStartDate,
    processingPercent,
    processingFixed,
    transactionFeePercent,
  } = parsed.data;
  const cogsMode = isValidCogsPercent(parsed.data.cogsPercent)
    ? "percent"
    : isCogsMode(parsed.data.cogsMode ?? "")
      ? parsed.data.cogsMode
      : defaultCogsMode();
  if (cogsMode === "percent" && !isValidCogsPercent(parsed.data.cogsPercent)) {
    return {
      error: "Enter the percent of revenue to use as COGS (0–100).",
    };
  }
  const cogsPercent =
    cogsMode === "percent" ? parsed.data.cogsPercent : null;
  const cogsInputCurrency = isCogsInputCurrency(
    parsed.data.cogsInputCurrency ?? "",
  )
    ? parsed.data.cogsInputCurrency
    : defaultCogsInputCurrency();

  const importDay = parseDateInput(importStartDate);
  if (!importDay) {
    return { error: "Invalid import date." };
  }
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  if (importDay > today) {
    return { error: "The import date can’t be in the future." };
  }

  // Obtém um token (client credentials) e testa a ligação antes de guardar.
  let shop;
  let grantedScopes: string[] = [];
  try {
    const token = await getClientCredentialsToken(
      shopDomain,
      clientId,
      clientSecret,
    );
    const missing = missingShopifyScopes(token.scope);
    if (missing.length > 0) {
      return { error: formatMissingScopesMessage(missing) };
    }
    grantedScopes = [...parseShopifyScopeList(token.scope)];
    shop = await testShopifyConnection(shopDomain, token.accessToken);
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to connect to Shopify.",
    };
  }

  // Encripta as credenciais (client id/secret) num blob (AES-256-GCM).
  // O token é de curta duração e é obtido de novo em cada sincronização.
  let credentials: string;
  try {
    credentials = encrypt(JSON.stringify({ clientId, clientSecret }));
  } catch {
    return {
      error:
        "ENCRYPTION_KEY missing or invalid (32 bytes base64). Set it in .env.",
    };
  }

  await connectToDatabase();

  const targetWorkspaceId =
    parsed.data.workspaceId?.trim() || user.workspaceId;
  const canAdd = await Membership.findOne({
    userId: user.id,
    workspaceId: targetWorkspaceId,
    status: "active",
    role: { $in: ["owner", "admin", "editor"] },
  });
  if (!canAdd) {
    return { error: "You don’t have permission to add stores to this workspace." };
  }

  const tz = normalizeStoreTimezone(shop.ianaTimezone);
  const floorKey = dateKeyInTimezone(importDay, tz);
  const feeConfig = normalizeFeeConfig({
    processingPercent,
    processingFixed,
    transactionFeePercent,
  });
  const feeSchedule: FeeScheduleEntry[] = [
    { effectiveFromKey: floorKey, ...feeConfig },
  ];
  const cogsSchedule =
    cogsMode === "percent" && isValidCogsPercent(cogsPercent)
      ? [
          {
            effectiveFromKey: floorKey,
            cogsPercent,
            cogsPercentIncludesEuFee: Boolean(
              parsed.data.cogsPercentIncludesEuFee,
            ),
          },
        ]
      : [];

  const bankrollMode = parsed.data.bankrollMode === "own" ? "own" : "workspace";
  let startingBalance = 0;
  let startingBalanceDate: Date | null = null;
  if (bankrollMode === "own") {
    const bal = parsed.data.startingBalance ?? 0;
    const dateRaw = parsed.data.startingBalanceDate?.trim() ?? "";
    if (bal > 0 && !dateRaw) {
      return {
        error:
          "Enter the starting balance date, or choose “Use workspace bankroll”.",
      };
    }
    if (dateRaw) {
      const d = parseDateInput(dateRaw);
      if (!d) return { error: "Invalid starting balance date." };
      startingBalanceDate = d;
    }
    startingBalance = bal;
    if (startingBalance > 0 && !startingBalanceDate) {
      return { error: "Enter the starting balance date." };
    }
  }

  await Store.create({
    workspaceId: targetWorkspaceId,
    name,
    platform: "shopify",
    shopDomain: shop.myshopifyDomain || normalizeShopDomain(shopDomain),
    displayUrl: normalizeDisplayUrl(displayUrl),
    currency: shop.currencyCode || "EUR",
    cogsMode,
    cogsPercent,
    cogsPercentIncludesEuFee: Boolean(parsed.data.cogsPercentIncludesEuFee),
    cogsSchedule,
    euFeeSchedule: defaultEuFeeSchedule(),
    cogsInputCurrency,
    profitSharePercent: parsed.data.profitSharePercent,
    credentials,
    scopes: grantedScopes,
    importStartDate: importDay,
    ianaTimezone: shop.ianaTimezone || undefined,
    feeConfig,
    feeSchedule,
    startingBalance,
    startingBalanceDate,
    freeShipping: parsed.data.freeShipping !== false,
    status: "active",
  });

  redirect("/lojas");
}

export async function syncStoreAction(
  _prev: SyncState,
  formData: FormData,
): Promise<SyncState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!ROLES_THAT_CAN_EDIT.includes(user.role)) {
    return { error: "You don’t have permission to sync." };
  }

  const storeId = String(formData.get("storeId") ?? "");
  if (!storeId) return { error: "Invalid store." };

  await connectToDatabase();
  const storeDoc = await findStoreForUser(user, storeId, "_id");
  if (!storeDoc) return { error: "Store not found or no access." };

  try {
    const r = await syncStore(storeId);
    revalidatePath("/lojas");
    revalidatePath("/dashboard");
    revalidatePath("/payouts");
    revalidatePath("/tesouraria");
    revalidatePath("/metricas");
    const sessionPart = r.sessionMetricsError
      ? `sessions: error — ${r.sessionMetricsError}`
      : `${r.sessionMetricsDays} session day${r.sessionMetricsDays === 1 ? "" : "s"}`;
    return {
      ok: true,
      message: r.payoutsError
        ? `${r.orders} orders · ${r.products} products · ${sessionPart} · payouts: ${r.payoutsError}`
        : `${r.orders} orders · ${r.products} products · ${sessionPart} · ${r.payouts} payouts · ${r.balanceTransactions} pending`,
    };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Sync failed.",
    };
  }
}
