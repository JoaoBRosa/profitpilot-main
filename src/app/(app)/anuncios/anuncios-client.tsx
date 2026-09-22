"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace-context";
import { scopeQueryFromInput } from "@/lib/scope-query";
import type { AdSpendOverviewView, AdSpendView } from "@/lib/ad-spend-view";
import { AnunciosStoreView } from "@/components/anuncios/anuncios-store-view";
import { TestedCollectionsPanel } from "@/components/anuncios/tested-collections-panel";
import { ClearAdSpendPanel } from "@/components/anuncios/clear-ad-spend-panel";
import { LIVE_DATA_POLL_MS } from "@/lib/ad-sync-constants";
import { LastSyncBadge } from "@/components/last-sync-badge";
import { PageTabCard, PageTabs } from "@/components/page-tabs";
import { withLiveFreshParam } from "@/lib/refresh-live-queries";

async function fetchAdSpendView(storeId: string | null): Promise<AdSpendView> {
  const url = storeId
    ? `/api/anuncios/view?store=${encodeURIComponent(storeId)}`
    : "/api/anuncios/view";
  const res = await fetch(withLiveFreshParam(url), { cache: "no-store" });
  if (!res.ok) throw new Error("Falha ao carregar ad spend.");
  return res.json();
}

export function AnunciosClient() {
  const { workspaceId } = useWorkspace();
  const storeId = useSearchParams().get("store");
  const queryClient = useQueryClient();

  const { data, isError, isFetching } = useQuery({
    queryKey: ["ad-spend-view", workspaceId, storeId],
    queryFn: () => fetchAdSpendView(storeId),
    initialData: () =>
      queryClient.getQueryData<AdSpendView>([
        "ad-spend-view",
        workspaceId,
        storeId,
      ]),
    placeholderData: (prev) => prev,
    staleTime: LIVE_DATA_POLL_MS - 10_000,
    refetchInterval: LIVE_DATA_POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    if (!data || data.mode !== "overview") return;
    const ids = data.overview.summaries.map((s) => s.storeId).slice(0, 6);
    for (const id of ids) {
      void queryClient.prefetchQuery({
        queryKey: ["ad-spend-view", workspaceId, id],
        queryFn: () => fetchAdSpendView(id),
        staleTime: LIVE_DATA_POLL_MS - 10_000,
      });
    }
  }, [data, queryClient, workspaceId]);

  const onDataChanged = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["ad-spend-view", workspaceId, storeId],
    });
    void queryClient.invalidateQueries({ queryKey: ["metrics-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["treasury"] });
    void queryClient.invalidateQueries({ queryKey: ["ad-campaigns"] });
    void queryClient.invalidateQueries({ queryKey: ["decision-summary"] });
  }, [queryClient, workspaceId, storeId]);

  if (isError) {
    return (
      <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
        Não foi possível carregar os dados. A tentar novamente…
      </p>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-48 animate-pulse rounded-lg bg-muted" />
        <div className="h-40 animate-pulse rounded-lg border border-border bg-muted" />
      </div>
    );
  }

  if (data.mode === "overview") {
    return (
      <AnunciosOverview
        summaries={data.overview.summaries}
        collections={data.overview.collections}
        stores={data.overview.stores}
        canEdit={data.overview.canEdit}
        canPurgeAdSpend={data.overview.canPurgeAdSpend}
        lastSyncedAt={data.lastSyncedAt}
        isFetching={isFetching}
        onDataChanged={onDataChanged}
      />
    );
  }

  return (
    <AnunciosStoreView
      store={data.store}
      lastSyncedAt={data.lastSyncedAt}
      isFetching={isFetching}
      onDataChanged={onDataChanged}
    />
  );
}

function AnunciosOverview({
  summaries,
  collections,
  stores,
  canEdit,
  canPurgeAdSpend,
  lastSyncedAt,
  isFetching,
  onDataChanged,
}: AdSpendOverviewView & {
  lastSyncedAt: string | null;
  isFetching: boolean;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<"lojas" | "colecoes">("lojas");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Anúncios</h1>
          <p className="text-sm text-muted-foreground">
            Ad spend e CTR manuais. Escolhe uma loja no topo para a performance
            diária e o P&L.
          </p>
        </div>
        <LastSyncBadge lastSyncedAt={lastSyncedAt} fetching={isFetching} />
      </div>

      <PageTabs
        tabs={[
          { id: "lojas", label: "Lojas" },
          { id: "colecoes", label: "Coleções testadas" },
        ]}
        active={tab}
        onChange={(id) => setTab(id as "lojas" | "colecoes")}
        ariaLabel="Secções de anúncios"
      />

      <PageTabCard>
        {tab === "lojas" &&
          (summaries.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Liga uma loja para registar ad spend.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-muted-foreground">
                    <th className="px-1 py-3 sm:px-2">Loja</th>
                    <th className="px-2 py-3 text-right">Dias em falta</th>
                    <th className="px-2 py-3">Ontem</th>
                    <th className="px-2 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((s) => {
                    const qs = scopeQueryFromInput({ store: s.storeId });
                    return (
                      <tr key={s.storeId} className="border-t border-border">
                        <td className="px-1 py-3 font-medium sm:px-2" data-sensitive>
                          {s.storeName}
                        </td>
                        <td className="px-2 py-3 text-right tabular-nums">
                          {s.missingCount}
                        </td>
                        <td className="px-2 py-3">
                          {s.yesterdayMissing ? (
                            <span className="text-xs font-medium text-warning">
                              Em falta
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              OK
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-3 text-right">
                          <Link
                            href={qs ? `/anuncios?${qs}` : "/anuncios"}
                            className="text-xs font-medium text-accent hover:underline"
                          >
                            Abrir
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}

        {tab === "colecoes" && (
          <TestedCollectionsPanel
            stores={stores}
            rows={collections}
            canEdit={canEdit}
            onChanged={onDataChanged}
          />
        )}
      </PageTabCard>

      {canPurgeAdSpend && <ClearAdSpendPanel onCleared={onDataChanged} />}
    </div>
  );
}
