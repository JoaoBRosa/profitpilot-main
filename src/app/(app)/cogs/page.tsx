import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { Store } from "@/models/Store";
import { Workspace } from "@/models/Workspace";
import { Order } from "@/models/Order";
import { activeStoreQueryForUser } from "@/lib/store-scope";
import { canAccessStore } from "@/lib/store-access";
import { ProductCost } from "@/models/ProductCost";
import { listSoldVariantsMissingCost } from "@/lib/cogs";
import {
  buildCogsDayRows,
  countMissingCogsDays,
  cogsMissingLabel,
  getBaseCurrency,
  listOrdersForCogsPanel,
} from "@/lib/manual-cogs";
import { mergePaidOrderFilter } from "@/lib/order-financial-status";
import { appliesAutoEuCustomsFees } from "@/lib/eu-category-fees";
import { cogsScheduleAppliesEuFee } from "@/lib/cogs-schedule";
import {
  COGS_MODE_LABELS,
  tracksVariantCogs,
  type CogsMode,
} from "@/lib/cogs-modes";
import { CostRow, type CostRowData } from "./cost-row";
import { CogsCsvImport } from "./cogs-csv-import";
import { OrderCogsPanel } from "./order-cogs-panel";
import { DayCogsPanel } from "./day-cogs-panel";
import { CogsView } from "@/components/cogs/cogs-view";
import { PageTabCard } from "@/components/page-tabs";

export const metadata: Metadata = { title: "Costs (COGS)" };

export default async function CogsPage({
  searchParams,
}: {
  searchParams: Promise<{ store?: string }>;
}) {
  const { store: storeId } = await searchParams;

  const user = await getCurrentUser();
  await connectToDatabase();

  if (!user) return null;

  const stores = await Store.find(activeStoreQueryForUser(user))
    .select("name currency cogsMode cogsPercent cogsPercentIncludesEuFee cogsSchedule cogsInputCurrency workspaceId importStartDate createdAt ianaTimezone")
    .lean();
  const scoped =
    storeId && canAccessStore(user.storeAccess, storeId)
      ? stores.find((s) => String(s._id) === storeId)
      : null;
  const storeMap = new Map(
    stores.map((s) => [
      String(s._id),
      {
        name: s.name,
        currency: s.currency ?? "EUR",
        cogsMode: (s.cogsMode ?? "shopify") as CogsMode,
        cogsInputCurrency: s.cogsInputCurrency ?? "EUR",
      },
    ]),
  );
  const activeMode = scoped
    ? ((scoped.cogsMode ?? "shopify") as CogsMode)
    : null;
  const variantStoreIds = scoped
    ? tracksVariantCogs(activeMode)
      ? [scoped._id]
      : []
    : stores
        .filter((s) => tracksVariantCogs(s.cogsMode))
        .map((s) => s._id);

  const baseCurrency = scoped
    ? await getBaseCurrency(scoped.workspaceId)
    : (
        await Workspace.findById(user.workspaceId).select("baseCurrency").lean()
      )?.baseCurrency ?? "EUR";

  let orderRows: Awaited<ReturnType<typeof listOrdersForCogsPanel>> = [];
  let dayRows: Awaited<ReturnType<typeof buildCogsDayRows>> = [];

  if (scoped && activeMode === "order") {
    orderRows = await listOrdersForCogsPanel(scoped._id);
  }
  if (scoped && activeMode === "day") {
    dayRows = await buildCogsDayRows(scoped, baseCurrency);
  }

  type ManualStoreLink = {
    id: string;
    name: string;
    mode: CogsMode;
    missing: number;
  };
  const manualStoreLinks: ManualStoreLink[] = [];
  if (!scoped) {
    for (const s of stores) {
      const mode = (s.cogsMode ?? "shopify") as CogsMode;
      if (mode === "day") {
        const missing = await countMissingCogsDays(s);
        if (missing > 0) {
          manualStoreLinks.push({
            id: String(s._id),
            name: s.name,
            mode,
            missing,
          });
        }
      } else if (mode === "order") {
        const missing = await Order.countDocuments(
          mergePaidOrderFilter({ storeId: s._id, manualCogs: null }),
        );
        if (missing > 0) {
          manualStoreLinks.push({
            id: String(s._id),
            name: s.name,
            mode,
            missing,
          });
        }
      }
    }
  }

  const showEuCustomsFeeInfo =
    scoped &&
    activeMode &&
    appliesAutoEuCustomsFees(activeMode, {
      cogsPercentIncludesEuFee: scoped.cogsPercentIncludesEuFee,
      cogsScheduleAppliesEuFee:
        activeMode === "percent"
          ? cogsScheduleAppliesEuFee(
              scoped.cogsSchedule,
              scoped.cogsPercentIncludesEuFee,
            )
          : undefined,
    });

  const showVariantTable = variantStoreIds.length > 0;

  const soldMissing = showVariantTable
    ? await listSoldVariantsMissingCost(variantStoreIds)
    : [];

  const costDocs =
    soldMissing.length > 0
      ? await ProductCost.find({
          storeId: { $in: variantStoreIds },
          variantId: { $in: soldMissing.map((s) => s.variantId) },
        }).lean()
      : [];
  const costByKey = new Map(
    costDocs.map((c) => [`${c.storeId}:${c.variantId}`, c]),
  );

  const rows: CostRowData[] = soldMissing.map((s) => {
    const store = storeMap.get(s.storeId);
    const cost = costByKey.get(`${s.storeId}:${s.variantId}`);
    return {
      storeId: s.storeId,
      storeName: store?.name ?? "—",
      variantId: s.variantId,
      title: cost?.title ?? s.title,
      shopifyCost: cost?.unitCost ?? 0,
      manualCost: cost?.manualCost ?? null,
      manualFrom: cost?.manualCostFrom
        ? new Date(cost.manualCostFrom).toISOString()
        : null,
      currency: store?.currency ?? "EUR",
      inputCurrency: store?.cogsInputCurrency ?? "EUR",
      unitsSold: s.unitsSold,
      orderCount: s.orderCount,
    };
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {scoped ? (
            <>
              COGS · <span data-sensitive>{scoped.name}</span>
            </>
          ) : (
            "Costs (COGS)"
          )}
        </h1>
        {scoped && activeMode && (
          <p className="mt-1 text-sm text-muted-foreground">
            Modo: {COGS_MODE_LABELS[activeMode]}
            {scoped.cogsInputCurrency && activeMode !== "shopify"
              ? ` · entrada em ${scoped.cogsInputCurrency}`
              : ""}
            {baseCurrency !== (scoped.currency ?? "EUR")
              ? ` · dashboard em ${baseCurrency}`
              : ""}
          </p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">
            {activeMode === "order"
            ? "Enter the total cost of each order. Profit uses these amounts."
            : activeMode === "day"
              ? "Enter total COGS per calendar day (store timezone)."
              : activeMode === "percent"
                ? `COGS = ${
                    scoped?.cogsPercent != null
                      ? `${String(scoped.cogsPercent).replace(".", ",")}%`
                      : "—%"
                  } of each sale’s gross revenue for the current cost structure. Earlier dates can use a different % and EU-fee setting. Change structures in Settings.`
                : scoped
                ? "Products sold on this store without a defined cost."
                : showVariantTable
                  ? "Products sold without cost (Shopify stores or by variant)."
                  : "Select a store to manage COGS by day, by order, or as % of revenue."}
        </p>
        {showEuCustomsFeeInfo && scoped && (
          <p className="mt-2 text-sm text-muted-foreground">
            The EU customs fee (€3 per paid order until 31 Oct 2026, then €5
            from 1 Nov, on EU destinations) is not in COGS % — it is its own
            line on P&amp;L. It counts on the day and is corrected on sync if
            cancelled without shipment — see the detail on the{" "}
            <a
              href={`/metricas?store=${String(scoped._id)}`}
              className="text-accent hover:underline"
            >
              Metrics overview
            </a>{" "}
            or on the store dashboard.
          </p>
        )}
      </div>

      <CogsView
        mode={
          activeMode === "order"
            ? "order"
            : activeMode === "day"
              ? "day"
              : activeMode === "percent"
                ? "percent"
                : showVariantTable
                  ? "variant"
                  : null
        }
        missingCount={rows.length}
        manualStoreLinks={
          manualStoreLinks.length > 0 ? (
            <PageTabCard>
              <h2 className="text-lg font-semibold">Missing manual COGS</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Select the store to fill in what’s missing (by day or by
                order).
              </p>
              <ul className="mt-4 space-y-2">
                {manualStoreLinks.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/cogs?store=${s.id}`}
                      className="text-sm font-medium text-accent hover:underline"
                    >
                      {s.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {" "}
                      · {COGS_MODE_LABELS[s.mode]} ·{" "}
                      {cogsMissingLabel(s.mode, s.missing)}
                    </span>
                  </li>
                ))}
              </ul>
            </PageTabCard>
          ) : undefined
        }
        main={
          <>
            {scoped && activeMode === "percent" && (
              <PageTabCard>
                <h2 className="text-lg font-semibold">
                  COGS as a percentage of revenue
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Cada venda usa{" "}
                  {scoped.cogsPercent != null
                    ? `${String(scoped.cogsPercent).replace(".", ",")}%`
                    : "a percentagem definida"}{" "}
                  of gross revenue as product cost — without the dated EU fee,
                  which enters P&amp;L as its own line.
                  Refunds do not change COGS on the sale day — they enter on
                  P&amp;L no dia em que a Shopify os emite.
                </p>
                <p className="mt-3 text-sm">
                  <Link
                    href={`/definicoes?store=${String(scoped._id)}`}
                    className="font-medium text-accent hover:underline"
                  >
                    Change the percentage in store settings
                  </Link>
                </p>
              </PageTabCard>
            )}
            {scoped && activeMode === "order" && (
              <PageTabCard>
                <div className="mb-4">
                  <h2 className="text-lg font-semibold">COGS by order</h2>
                  <p className="text-sm text-muted-foreground">
                    {orderRows.filter((r) => r.missing).length} order
                    {orderRows.filter((r) => r.missing).length === 1
                      ? ""
                      : "s"}{" "}
                    without COGS on the panel.
                  </p>
                </div>
                <OrderCogsPanel
                  storeId={String(scoped._id)}
                  storeName={scoped.name}
                  baseCurrency={baseCurrency}
                  inputCurrency={scoped.cogsInputCurrency ?? "EUR"}
                  rows={orderRows}
                />
              </PageTabCard>
            )}
            {scoped && activeMode === "day" && (
              <PageTabCard>
                <div className="mb-4">
                  <h2 className="text-lg font-semibold">COGS por dia</h2>
                  <p className="text-sm text-muted-foreground">
                    Days with sales and no cost appear first.
                  </p>
                </div>
                <DayCogsPanel
                  storeId={String(scoped._id)}
                  storeName={scoped.name}
                  baseCurrency={baseCurrency}
                  inputCurrency={scoped.cogsInputCurrency ?? "EUR"}
                  rows={dayRows}
                />
              </PageTabCard>
            )}
          </>
        }
        csvImport={
          <CogsCsvImport
            stores={stores.map((s) => ({ id: String(s._id), name: s.name }))}
            defaultStoreId={scoped ? String(scoped._id) : undefined}
          />
        }
        variantTable={
          rows.length === 0 ? (
            <div className="p-12 text-center text-sm text-muted-foreground">
              {variantStoreIds.length === 0
                ? "Link a store and sync to see sold products."
                : "There are no sales without cost. Profit uses recorded COGS."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-muted-foreground">
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3 text-right">Vendidos</th>
                    <th className="px-4 py-3 text-right">Custo</th>
                    <th className="px-4 py-3">Origem</th>
                    <th className="px-4 py-3">Definir custo manual</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <CostRow key={`${r.storeId}:${r.variantId}`} row={r} />
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      />
    </div>
  );
}
