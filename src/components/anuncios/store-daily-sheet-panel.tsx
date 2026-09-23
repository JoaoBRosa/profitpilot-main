"use client";

import { useActionState, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DailySheetTable } from "@/components/anuncios/daily-sheet-table";
import { useWorkspace } from "@/components/workspace-context";
import {
  importUsdAdSpendSheetAction,
  type AdSpendState,
} from "@/app/(app)/anuncios/actions";
import type { StoreDailySheet } from "@/lib/metrics";
import { withLiveFreshParam } from "@/lib/refresh-live-queries";
import { cn } from "@/lib/utils";

const RANGES = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
] as const;

function isoDateOffset(daysBack: number) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysBack);
  return d.toISOString().slice(0, 10);
}

async function fetchSheet(
  storeId: string,
  from: string,
  to: string,
): Promise<StoreDailySheet & { canEdit: boolean }> {
  const qs = new URLSearchParams({ store: storeId, from, to });
  const res = await fetch(
    withLiveFreshParam(`/api/anuncios/daily-sheet?${qs.toString()}`),
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error("Falha ao carregar a folha diária.");
  return res.json();
}

export function StoreDailySheetPanel({
  storeId,
  mode,
  canEditFallback,
}: {
  storeId: string;
  mode: "performance" | "pnl";
  canEditFallback: boolean;
}) {
  const { workspaceId } = useWorkspace();
  const queryClient = useQueryClient();
  const [days, setDays] = useState<(typeof RANGES)[number]["days"]>(30);
  const from = isoDateOffset(days - 1);
  const to = isoDateOffset(0);

  const { data, isError, isFetching } = useQuery({
    queryKey: ["daily-sheet", workspaceId, storeId, from, to],
    queryFn: () => fetchSheet(storeId, from, to),
    staleTime: 30_000,
  });

  const [importState, importAction, importPending] = useActionState<
    AdSpendState,
    FormData
  >(importUsdAdSpendSheetAction, {});

  useEffect(() => {
    if (importState.ok) {
      void queryClient.invalidateQueries({
        queryKey: ["daily-sheet", workspaceId, storeId],
      });
      void queryClient.invalidateQueries({ queryKey: ["ad-spend-view"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics-summary"] });
    }
  }, [importState.ok, queryClient, workspaceId, storeId]);

  if (isError) {
    return (
      <p className="text-sm text-negative">
        Não foi possível carregar os dias. Tenta outra vez.
      </p>
    );
  }

  const canEdit = data?.canEdit ?? canEditFallback;
  const usdNote =
    data?.currency === "USD"
      ? "Ad spend e receita nesta loja ficam em USD (sem conversão)."
      : "Ad spend entra em USD e converte-se para EUR à taxa do dia, para bater certo com a receita.";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {mode === "performance" ? "Performance diária" : "P&L diário"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {mode === "performance"
              ? `CTR e ad spend à mão em USD. ATC, checkout e CVR vêm da Shopify (duas casas, ex. 0,16 %). ${usdNote}`
              : `Lucro do dia com ad spend manual em USD. ${usdNote}`}
            {isFetching || importPending ? " · a actualizar…" : ""}
          </p>
          {importState.error && (
            <p className="mt-1 text-xs text-negative">{importState.error}</p>
          )}
          {importState.ok && importState.deleted != null && (
            <p className="mt-1 text-xs text-positive">
              Importados {importState.deleted} dias da folha (USD
              {data?.currency === "USD" ? "" : " → EUR"}).
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && data?.hasSheetImport && (
            <form action={importAction}>
              <input type="hidden" name="storeId" value={storeId} />
              <button
                type="submit"
                disabled={importPending}
                className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-60"
              >
                {importPending ? "A importar…" : "Importar folha USD"}
              </button>
            </form>
          )}
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              onClick={() => setDays(r.days)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium",
                days === r.days
                  ? "border-accent bg-accent/10 text-foreground"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {!data ? (
        <div className="h-40 animate-pulse rounded-lg border border-border bg-muted" />
      ) : (
        <DailySheetTable
          storeId={storeId}
          rows={data.rows}
          currency={data.currency}
          canEdit={canEdit}
          mode={mode}
          onChanged={() => {
            void queryClient.invalidateQueries({
              queryKey: ["daily-sheet", workspaceId, storeId],
            });
            void queryClient.invalidateQueries({ queryKey: ["ad-spend-view"] });
            void queryClient.invalidateQueries({ queryKey: ["metrics-summary"] });
          }}
        />
      )}
    </div>
  );
}
