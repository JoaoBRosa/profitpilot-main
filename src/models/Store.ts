import mongoose, { Schema } from "mongoose";

const FeeConfigSchema = new Schema(
  {
    processingPercent: { type: Number, default: 0 },
    processingFixed: { type: Number, default: 0 },
    transactionFeePercent: { type: Number, default: 0 },
  },
  { _id: false },
);

const FeeScheduleEntrySchema = new Schema(
  {
    /** Dia civil YYYY-MM-DD (fuso da loja) — taxa aplica-se desde este dia. */
    effectiveFromKey: { type: String, required: true },
    processingPercent: { type: Number, default: 0 },
    processingFixed: { type: Number, default: 0 },
    transactionFeePercent: { type: Number, default: 0 },
  },
  { _id: false },
);

const CogsScheduleEntrySchema = new Schema(
  {
    /** Dia civil YYYY-MM-DD (fuso da loja) — esta estrutura vale desde este dia. */
    effectiveFromKey: { type: String, required: true },
    cogsPercent: { type: Number, required: true, min: 0, max: 100 },
    cogsPercentIncludesEuFee: { type: Boolean, default: false },
  },
  { _id: false },
);

const EuFeeScheduleEntrySchema = new Schema(
  {
    /** Dia civil YYYY-MM-DD (fuso da loja) — esta taxa UE vale desde este dia. */
    effectiveFromKey: { type: String, required: true },
    feePerOrderEur: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);

const SyncStateSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["idle", "running", "done", "error"],
      default: "idle",
    },
    phase: { type: String, default: null },
    progress: { type: Number, default: 0 },
    message: { type: String, default: "" },
    orderCursor: { type: String, default: null },
    productCursor: { type: String, default: null },
    /** Índice na lista ordenada de variantes vendidas (sync COGS em lotes). */
    productRefreshOffset: { type: Number, default: 0 },
    /** Variantes das orders novas desta sync (deduplicadas) — só sync incremental UI. */
    pendingCostVariantIds: { type: [String], default: [] },
    /** Offset no lote de pendingCostVariantIds (sync incremental UI). */
    pendingCostVariantOffset: { type: Number, default: 0 },
    /**
     * Variantes cujo custo Shopify mudou nesta sync (assimilação diferida no fim
     * da fase products, com reviseHistory).
     */
    changedCostVariantIds: { type: [String], default: [] },
    /** Variantes vendidas já processadas na fase de coleções (ProductCatalog). */
    catalogRefreshOffset: { type: Number, default: 0 },
    sessionRangeIndex: { type: Number, default: 0 },
    orderPagesDone: { type: Number, default: 0 },
    ordersImported: { type: Number, default: 0 },
    ordersUpdated: { type: Number, default: 0 },
    productsImported: { type: Number, default: 0 },
    payoutsImported: { type: Number, default: 0 },
    balanceTransactionsImported: { type: Number, default: 0 },
    sessionDaysSynced: { type: Number, default: 0 },
    error: { type: String, default: null },
    resultSummary: { type: String, default: null },
    startedAt: { type: Date, default: null },
    updatedAt: { type: Date, default: null },
    /** Reimportação total de orders (mantém COGS/ads). */
    fullOrderResync: { type: Boolean, default: false },
    ordersResyncManualCogs: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const StoreSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    platform: {
      type: String,
      enum: ["shopify", "woocommerce"],
      default: "shopify",
    },
    shopDomain: { type: String, trim: true },
    /** Domínio público (.com) — apresentação e reports; API usa shopDomain. */
    displayUrl: { type: String, trim: true },
    status: {
      type: String,
      enum: ["active", "paused", "archived"],
      default: "active",
    },
    /** Estado na operação (pipeline) — independente de active/paused/archived. */
    operationStatus: {
      type: String,
      enum: ["running", "waiting", "killed"],
      default: null,
    },
    /** Dia em que passou a «matada» — métricas financeiras só até este dia (inclusive). */
    operationKilledAt: { type: Date, default: null },
    /** Dias por ciclo de teste de coleções (modo operação). */
    collectionTestCycleDays: { type: Number, default: 5, min: 1, max: 60 },
    /** Avisar N dias antes do fim do ciclo / início agendado. */
    collectionReminderDaysBefore: { type: Number, default: 2, min: 0, max: 14 },
    currency: { type: String, default: "EUR" },
    /** Como o COGS é preenchido on this store. */
    cogsMode: {
      type: String,
      enum: ["shopify", "variant", "order", "day", "percent"],
      default: "shopify",
    },
    /** Percentagem da receita usada como COGS quando cogsMode === "percent" (0-100). */
    cogsPercent: { type: Number, default: null, min: 0, max: 100 },
    /**
     * When true, cogsPercent already covers the Win-Win EU fee —
     * do not add that fee again on the P&L.
     */
    cogsPercentIncludesEuFee: { type: Boolean, default: false },
    /**
     * Dated COGS % structures. Each entry applies from `effectiveFromKey`.
     * `cogsPercent` / `cogsPercentIncludesEuFee` mirror the latest entry.
     */
    cogsSchedule: { type: [CogsScheduleEntrySchema], default: [] },
    /**
     * Dated EU customs fee amounts. Empty = €3 from 2026-06-26 and €5 from 2026-11-01.
     */
    euFeeSchedule: { type: [EuFeeScheduleEntrySchema], default: [] },
    /**
     * Percent of this store’s *positive* net profit that counts in the P&L (0–100).
     * You always book 100% of costs. Partners only share profit, never losses.
     * 100 = fully yours. 50 = after costs, half the profit is yours.
     */
    profitSharePercent: { type: Number, default: 100, min: 0, max: 100 },
    /** Portes grátis ao cliente — ignora o valor de envio vindo da Shopify (fica sempre 0). */
    freeShipping: { type: Boolean, default: true },
    /** Currency usada na entrada manual de COGS (USD ou EUR). */
    cogsInputCurrency: {
      type: String,
      enum: ["EUR", "USD"],
      default: "EUR",
    },
    groupTags: { type: [String], default: [] },
    // Blob encriptado (AES-256-GCM) com { clientId, clientSecret, accessToken }
    credentials: { type: String },
    scopes: { type: [String], default: [] },
    importStartDate: { type: Date },
    feeConfig: { type: FeeConfigSchema, default: () => ({}) },
    /** History de taxas — cada entrada vale a partir de `effectiveFromKey`. */
    feeSchedule: { type: [FeeScheduleEntrySchema], default: [] },
    // Cash (por loja): saldo inicial conhecido numa data, ponto de partida
    // para o "do I have cash or not?" desta loja.
    startingBalance: { type: Number, default: 0 },
    startingBalanceDate: { type: Date },
    /**
     * Gateway externo (Multibanco, PayPal, etc.): dias úteis após cada order
     * paga até o dinheiro cair na conta. null/0 = não projectar (só Shopify Payments).
     */
    externalGatewayPayoutBusinessDays: {
      type: Number,
      default: null,
      min: 0,
      max: 60,
    },
    lastSyncAt: { type: Date },
    /** Rotação incremental: próximo lote de variantes vendidas a rever no catálogo. */
    catalogRefreshOffset: { type: Number, default: 0 },
    // Sincronização automática.
    autoSync: { type: Boolean, default: true },
    syncIntervalMinutes: { type: Number, default: 240 },
    lastSyncError: { type: String, default: null },
    // Saldo atual do Shopify Payments (ainda por pagar).
    paymentsBalance: { type: Number, default: 0 },
    paymentsBalanceUpdatedAt: { type: Date },
    /** Currency de payout Shopify Payments (ex. USD numa loja EUR). */
    paymentsPayoutCurrency: { type: String, default: null },
    // Erro específico do sync de payouts (ex.: falta de scope).
    payoutsError: { type: String, default: null },
    // Filtro persistente de sessões Shopify — código ISO (ex. BE) ou null = todos.
    // Espelho do 1.º de analyticsSessionCountries (legado + taxa UE).
    analyticsSessionCountry: { type: String, default: null },
    /** Países de sessões (ISO). Vazio = mundo. 2+ com order noutro país ⇒ COGS day. */
    analyticsSessionCountries: { type: [String], default: [] },
    /**
     * A partir deste dia (YYYY-MM-DD, fuso da loja) o COGS é manual por dia.
     * Dias anteriores mantêm o COGS automático já recorded nas orders.
     */
    cogsDayFromKey: { type: String, default: null },
    /** Modo antes do corte multi-país (para ler histórico automático). */
    cogsModePriorToDayForce: { type: String, default: null },
    lastSessionMetricsAt: { type: Date },
    lastSessionMetricsError: { type: String, default: null },
    /** Bump quando a query ShopifyQL de sessões muda — força re-sync. */
    sessionMetricsQueryVersion: { type: Number, default: 1 },
    // Fuso IANA da loja (ex. Europe/Brussels) — dias de revenue/orders alinhados com Shopify.
    ianaTimezone: { type: String, default: null },
    // Origem do fuso: "shopify" (auto, sobrescrito no sync) ou "manual" (override do user).
    timezoneSource: {
      type: String,
      enum: ["shopify", "manual"],
      default: "shopify",
    },
    /** Progresso do sync manual em passos (evita timeout em imports grandes). */
    syncState: { type: SyncStateSchema, default: () => ({ status: "idle" }) },
    /** Último registo/verificação de webhooks Shopify (orders/refunds). */
    webhooksRegisteredAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type StoreDoc = mongoose.InferSchemaType<typeof StoreSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Store =
  (mongoose.models.Store as mongoose.Model<StoreDoc>) ||
  mongoose.model<StoreDoc>("Store", StoreSchema);
