"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { ExportFormatLinks } from "@/components/export-format-links";
import type { AdSpendStoreView } from "@/lib/ad-spend-view";
import { AdSpendForm } from "@/app/(app)/anuncios/ad-spend-form";
import { AdSpendRow } from "@/app/(app)/anuncios/ad-spend-row";
import { LastSyncBadge } from "@/components/last-sync-badge";
import { PageTabCard, PageTabs } from "@/components/page-tabs";
import { StoreDailySheetPanel } from "@/components/anuncios/store-daily-sheet-panel";
import { TestedCollectionsPanel } from "@/components/anuncios/tested-collections-panel";
import { ClearAdSpendPanel } from "@/components/anuncios/clear-ad-spend-panel";
import { cn } from "@/lib/utils";

type TabId = "performance" | "pnl" | "colecoes" | "gasto";

const TABS: { id: TabId; label: string }[] = [
  { id: "performance", label: "Performance diária" },
  { id: "pnl", label: "P&L" },
  { id: "colecoes", label: "Coleções testadas" },
  { id: "gasto", label: "Gasto detalhado" },
];

export function AnunciosStoreView({
  store: s,
  lastSyncedAt,
  isFetching,
  onDataChanged,
}: {
  store: AdSpendStoreView;
  lastSyncedAt?: string | null;
  isFetching: boolean;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<TabId>("performance");

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Anúncios · <span data-sensitive>{s.storeName}</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ad spend e CTR à mão. ATC, checkout e CVR vêm da Shopify.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LastSyncBadge lastSyncedAt={lastSyncedAt} fetching={isFetching} />
          <ExportFormatLinks
            href={`/api/export/ad-spend?store=${encodeURIComponent(s.storeId)}`}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SummaryCard
          label="Dias em falta"
          value={String(s.missingCount)}
          tone={s.missingCount > 0 ? "warning" : "ok"}
          onClick={() => setTab("gasto")}
        />
        <SummaryCard
          label="Ontem"
          value={s.yesterdayMissing ? "Em falta" : "OK"}
          tone={s.yesterdayMissing ? "warning" : "ok"}
          onClick={() => setTab("gasto")}
        />
        <SummaryCard
          label="Coleções"
          value={String(s.collections.length)}
          tone={s.collections.length > 0 ? "ok" : "muted"}
          onClick={() => setTab("colecoes")}
        />
        <SummaryCard label="Moeda base" value={s.baseCurrency} tone="muted" />
      </div>

      {s.missingCount > 0 && tab !== "gasto" && tab !== "performance" && tab !== "pnl" && (
        <button
          type="button"
          onClick={() => setTab("performance")}
          className="flex w-full items-center gap-3 rounded-lg border border-warning/40 bg-warning/5 p-3 text-left text-sm hover:bg-warning/10"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong>{s.missingCount}</strong>{" "}
            {s.missingCount === 1 ? "dia em falta" : "dias em falta"}
            {s.yesterdayMissing ? " — incluindo ontem" : ""}. Preenche o ad spend
            na performance ou no P&L.
          </span>
        </button>
      )}

      <PageTabs
        tabs={TABS}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        ariaLabel="Secções de anúncios"
      />

      <PageTabCard>
        {tab === "performance" && (
          <StoreDailySheetPanel
            storeId={s.storeId}
            mode="performance"
            canEditFallback={s.canEdit}
          />
        )}

        {tab === "pnl" && (
          <StoreDailySheetPanel
            storeId={s.storeId}
            mode="pnl"
            canEditFallback={s.canEdit}
          />
        )}

        {tab === "colecoes" && (
          <TestedCollectionsPanel
            storeId={s.storeId}
            storeName={s.storeName}
            stores={s.stores}
            rows={s.collections}
            canEdit={s.canEdit}
            onChanged={onDataChanged}
          />
        )}

        {tab === "gasto" && (
          <div className="space-y-8">
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold">Gasto por plataforma</h2>
                <p className="text-sm text-muted-foreground">
                  Meta, Google e TikTok por dia, na moeda que usaste. Sugestão:
                  ontem ({s.yesterday}).
                </p>
              </div>
              <AdSpendForm
                storeId={s.storeId}
                storeName={s.storeName}
                baseCurrency={s.baseCurrency}
                defaultDate={s.yesterday}
                todayKey={s.today}
                minDate={s.minDate}
                canEdit={s.canEdit}
                onSaved={onDataChanged}
                embedded
              />
            </div>

            <div className="space-y-4 border-t border-border pt-6">
              <div>
                <h2 className="text-lg font-semibold">Histórico diário</h2>
                <p className="text-sm text-muted-foreground">
                  {s.calendar.length} dias desde importação · {s.missingCount} em
                  falta
                </p>
              </div>
              <div className="overflow-x-auto -mx-4 sm:-mx-5">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs font-medium text-muted-foreground">
                      <th className="px-4 py-3 sm:px-5">Dia</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">
                        Total ({s.baseCurrency})
                      </th>
                      <th className="px-4 py-3 w-28">Ação</th>
                      <th className="px-4 py-3 w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {s.calendar.map((row) => (
                      <AdSpendRow
                        key={`${row.dateKey}-${row.revisionAt ?? "new"}`}
                        row={row}
                        storeId={s.storeId}
                        canEdit={s.canEdit}
                        onChanged={onDataChanged}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </PageTabCard>

      {s.canPurgeAdSpend && <ClearAdSpendPanel onCleared={onDataChanged} />}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  tone: "ok" | "warning" | "muted";
  onClick?: () => void;
}) {
  const inner = (
    <>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-xl font-semibold tabular-nums",
          tone === "warning" && "text-warning",
          tone === "ok" && "text-foreground",
          tone === "muted" && "text-muted-foreground",
        )}
      >
        {value}
      </p>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="rounded-lg border border-border bg-surface p-3 text-left hover:bg-muted/50 sm:p-4"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-3 sm:p-4">
      {inner}
    </div>
  );
}
