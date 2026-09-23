"use client";

import { useActionState, useEffect } from "react";
import { DecimalInput } from "@/components/decimal-input";
import { Sensitive } from "@/components/privacy-mode";
import {
  saveDailySheetRowAction,
  type AdSpendState,
} from "@/app/(app)/anuncios/actions";
import { formatCurrency, formatFunnelPercent } from "@/lib/utils";
import type { StoreDailySheetRow } from "@/lib/metrics";

const inputCls =
  "w-[5.5rem] rounded-md border border-border bg-background px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-accent";

function fmtPct(v: number | null) {
  return v == null ? "—" : formatFunnelPercent(v);
}

function usdDefault(row: StoreDailySheetRow) {
  if (row.adSpendUsd != null) return String(row.adSpendUsd).replace(".", ",");
  return "";
}

export function DailySheetTable({
  storeId,
  rows,
  currency,
  canEdit,
  mode,
  onChanged,
}: {
  storeId: string;
  rows: StoreDailySheetRow[];
  currency: string;
  canEdit: boolean;
  mode: "performance" | "pnl";
  onChanged?: () => void;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">Sem dias neste intervalo.</p>
    );
  }

  const money = (v: number) => formatCurrency(v, currency);
  const showConversionHint = currency.toUpperCase() !== "USD";

  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="text-left text-xs font-medium text-muted-foreground">
              <th className="px-3 py-2">Dia</th>
              {mode === "pnl" && (
                <>
                  <th className="px-3 py-2 text-right">Receita</th>
                  <th className="px-3 py-2 text-right">COGS</th>
                  <th className="px-3 py-2 text-right">Envio</th>
                  <th className="px-3 py-2 text-right">Taxas</th>
                </>
              )}
              <th className="px-3 py-2 text-right">Ad spend (USD)</th>
              {mode === "performance" && (
                <>
                  <th className="px-3 py-2 text-right">CTR %</th>
                  <th className="px-3 py-2 text-right">Sessões</th>
                  <th className="px-3 py-2 text-right">ATC %</th>
                  <th className="px-3 py-2 text-right">Checkout %</th>
                  <th className="px-3 py-2 text-right">CVR %</th>
                </>
              )}
              {mode === "pnl" && (
                <>
                  <th className="px-3 py-2 text-right">Despesas</th>
                  <th className="px-3 py-2 text-right">Outras rec.</th>
                  <th className="px-3 py-2 text-right">Lucro</th>
                </>
              )}
              {canEdit && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <DesktopRow
                key={`${row.dateKey}-${row.adSpendUsd ?? "empty"}`}
                storeId={storeId}
                row={row}
                canEdit={canEdit}
                mode={mode}
                money={money}
                showConversionHint={showConversionHint}
                onChanged={onChanged}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 lg:hidden">
        {rows.map((row) => (
          <MobileCard
            key={`${row.dateKey}-${row.adSpendUsd ?? "empty"}`}
            storeId={storeId}
            row={row}
            canEdit={canEdit}
            mode={mode}
            money={money}
            showConversionHint={showConversionHint}
            onChanged={onChanged}
          />
        ))}
      </div>
    </>
  );
}

function DesktopRow({
  storeId,
  row,
  canEdit,
  mode,
  money,
  showConversionHint,
  onChanged,
}: {
  storeId: string;
  row: StoreDailySheetRow;
  canEdit: boolean;
  mode: "performance" | "pnl";
  money: (v: number) => string;
  showConversionHint: boolean;
  onChanged?: () => void;
}) {
  const formId = `sheet-${mode}-${row.dateKey}`;
  const [state, action] = useActionState<AdSpendState, FormData>(
    saveDailySheetRowAction,
    {},
  );

  useEffect(() => {
    if (state.ok) onChanged?.();
  }, [state.ok, onChanged]);

  return (
    <tr className="border-t border-border">
      <td className="px-3 py-2 whitespace-nowrap">
        <form id={formId} action={action}>
          <input type="hidden" name="storeId" value={storeId} />
          <input type="hidden" name="date" value={row.dateKey} />
        </form>
        {row.dateLabel}
        {state.error && (
          <p className="mt-1 max-w-[10rem] text-xs text-negative">{state.error}</p>
        )}
      </td>
      {mode === "pnl" && (
        <>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.revenue)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.cogs)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.shipping)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.fees)}</Sensitive>
          </td>
        </>
      )}
      <td className="px-3 py-2 text-right">
        {canEdit ? (
          <div className="flex flex-col items-end gap-0.5">
            <DecimalInput
              form={formId}
              name="adSpend"
              className={inputCls}
              defaultValue={usdDefault(row)}
              placeholder="USD"
            />
            {showConversionHint && row.adSpend != null && (
              <span className="text-[10px] text-muted-foreground">
                <Sensitive>{money(row.adSpend)}</Sensitive>
              </span>
            )}
          </div>
        ) : (
          <Sensitive>
            {row.adSpendUsd != null
              ? formatCurrency(row.adSpendUsd, "USD")
              : "—"}
          </Sensitive>
        )}
      </td>
      {mode === "performance" && (
        <>
          <td className="px-3 py-2 text-right">
            {canEdit ? (
              <DecimalInput
                form={formId}
                name="ctr"
                className={inputCls}
                defaultValue={row.ctr != null ? String(row.ctr).replace(".", ",") : ""}
                placeholder="0,16"
              />
            ) : (
              <Sensitive>{row.ctr != null ? fmtPct(row.ctr) : "—"}</Sensitive>
            )}
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>
              {row.sessions != null
                ? row.sessions.toLocaleString("pt-PT")
                : "—"}
            </Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{fmtPct(row.atcPct)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{fmtPct(row.checkoutPct)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{fmtPct(row.cvrPct)}</Sensitive>
          </td>
        </>
      )}
      {mode === "pnl" && (
        <>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.operatingExpenses)}</Sensitive>
          </td>
          <td className="px-3 py-2 text-right tabular-nums">
            <Sensitive>{money(row.otherIncome)}</Sensitive>
          </td>
          <td
            className={`px-3 py-2 text-right tabular-nums font-medium ${row.profit >= 0 ? "text-positive" : "text-negative"}`}
          >
            <Sensitive>{money(row.profit)}</Sensitive>
          </td>
        </>
      )}
      {canEdit && (
        <td className="px-3 py-2 text-right">
          <button
            form={formId}
            type="submit"
            className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
          >
            Guardar
          </button>
        </td>
      )}
    </tr>
  );
}

function MobileCard({
  storeId,
  row,
  canEdit,
  mode,
  money,
  showConversionHint,
  onChanged,
}: {
  storeId: string;
  row: StoreDailySheetRow;
  canEdit: boolean;
  mode: "performance" | "pnl";
  money: (v: number) => string;
  showConversionHint: boolean;
  onChanged?: () => void;
}) {
  const [state, action] = useActionState<AdSpendState, FormData>(
    saveDailySheetRowAction,
    {},
  );

  useEffect(() => {
    if (state.ok) onChanged?.();
  }, [state.ok, onChanged]);

  return (
    <form action={action} className="rounded-lg border border-border bg-background p-3">
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="date" value={row.dateKey} />
      <p className="text-sm font-medium">{row.dateLabel}</p>
      {state.error && (
        <p className="mt-1 text-xs text-negative">{state.error}</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        {mode === "pnl" && (
          <>
            <Readout label="Receita" value={money(row.revenue)} />
            <Readout label="COGS" value={money(row.cogs)} />
            <Readout label="Envio" value={money(row.shipping)} />
            <Readout label="Taxas" value={money(row.fees)} />
          </>
        )}
        <label className="text-[11px] font-medium text-muted-foreground">
          Ad spend (USD)
          {canEdit ? (
            <DecimalInput
              name="adSpend"
              className={`${inputCls} mt-1 w-full`}
              defaultValue={usdDefault(row)}
              placeholder="USD"
            />
          ) : (
            <span className="mt-1 block text-sm text-foreground">
              <Sensitive>
                {row.adSpendUsd != null
                  ? formatCurrency(row.adSpendUsd, "USD")
                  : "—"}
              </Sensitive>
            </span>
          )}
          {showConversionHint && row.adSpend != null && (
            <span className="mt-0.5 block text-[10px] text-muted-foreground">
              <Sensitive>{money(row.adSpend)}</Sensitive>
            </span>
          )}
        </label>
        {mode === "performance" && (
          <>
            <label className="text-[11px] font-medium text-muted-foreground">
              CTR %
              {canEdit ? (
                <DecimalInput
                  name="ctr"
                  className={`${inputCls} mt-1 w-full`}
                  defaultValue={row.ctr != null ? String(row.ctr).replace(".", ",") : ""}
                  placeholder="0,16"
                />
              ) : (
                <span className="mt-1 block text-sm text-foreground">
                  <Sensitive>{row.ctr != null ? fmtPct(row.ctr) : "—"}</Sensitive>
                </span>
              )}
            </label>
            <Readout
              label="Sessões"
              value={
                row.sessions != null
                  ? row.sessions.toLocaleString("pt-PT")
                  : "—"
              }
            />
            <Readout label="ATC %" value={fmtPct(row.atcPct)} />
            <Readout label="Checkout %" value={fmtPct(row.checkoutPct)} />
            <Readout label="CVR %" value={fmtPct(row.cvrPct)} />
          </>
        )}
        {mode === "pnl" && (
          <>
            <Readout label="Despesas" value={money(row.operatingExpenses)} />
            <Readout label="Outras rec." value={money(row.otherIncome)} />
            <Readout
              label="Lucro"
              value={money(row.profit)}
              tone={row.profit >= 0 ? "text-positive" : "text-negative"}
            />
          </>
        )}
      </div>
      {canEdit && (
        <button
          type="submit"
          className="mt-3 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          Guardar
        </button>
      )}
    </form>
  );
}

function Readout({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={`text-sm tabular-nums ${tone ?? ""}`}>
        <Sensitive>{value}</Sensitive>
      </p>
    </div>
  );
}
