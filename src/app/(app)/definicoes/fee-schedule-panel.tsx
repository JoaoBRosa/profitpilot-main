"use client";

import { useActionState } from "react";
import {
  addFeeScheduleEntryAction,
  deleteFeeScheduleEntryAction,
  type FeeScheduleState,
} from "./fee-schedule-actions";
import type { FeeScheduleEntryView } from "@/lib/fee-schedule";
import { DecimalInput } from "@/components/decimal-input";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

function DeleteFeeEntryButton({
  storeId,
  effectiveFromKey,
  disabled,
}: {
  storeId: string;
  effectiveFromKey: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<FeeScheduleState, FormData>(
    deleteFeeScheduleEntryAction,
    {},
  );
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Remove this fee from the history?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="effectiveFromKey" value={effectiveFromKey} />
      <button
        type="submit"
        disabled={pending || disabled}
        title={disabled ? "You can’t remove the only fee." : "Remove"}
        className="text-xs font-medium text-negative hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
      >
        {pending ? "…" : "Remove"}
      </button>
      {state.error && (
        <p className="mt-1 text-xs text-negative">{state.error}</p>
      )}
    </form>
  );
}

export function FeeSchedulePanel({
  storeId,
  canEdit,
  importStartDateKey,
  entries,
  currentLabel,
  defaultProcessingPercent,
  defaultProcessingFixed,
  defaultTransactionFeePercent,
  currencyConversionPercent = 0,
}: {
  storeId: string;
  canEdit: boolean;
  importStartDateKey: string | null;
  entries: FeeScheduleEntryView[];
  currentLabel: string;
  defaultProcessingPercent: number;
  defaultProcessingFixed: number;
  defaultTransactionFeePercent: number;
  currencyConversionPercent?: number;
}) {
  const [state, action, pending] = useActionState<
    FeeScheduleState,
    FormData
  >(addFeeScheduleEntryAction, {});

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="mb-4">
        <p className="text-sm font-medium">Processing fees (fallback)</p>
        <p className="text-xs text-muted-foreground">
          With Shopify Payments, actual fees come automatically from balance
          transactions on sync. This calendar only applies to orders without a
          real fee (external gateway or missing Shopify data).
        </p>
        <p className="mt-2 text-sm">
          Current fee:{" "}
          <span className="font-medium tabular-nums">{currentLabel}</span>
        </p>
        {currencyConversionPercent > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            Automatically includes{" "}
            {currencyConversionPercent.toFixed(2)}% Shopify currency conversion
            (store ≠ payout currency).
          </p>
        )}
      </div>

      {entries.length > 0 && (
        <div className="mb-4 rounded-lg border border-border">
          <div className="border-b border-border px-4 py-2">
            <p className="text-xs font-medium text-muted-foreground">
              Fee history
            </p>
          </div>
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <li
                key={e.effectiveFromKey}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <span className="tabular-nums text-muted-foreground">
                  From {e.effectiveFromLabel}
                  {e.isLatest ? (
                    <span className="ml-2 text-xs font-medium text-accent">
                      current
                    </span>
                  ) : null}
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-medium tabular-nums">{e.label}</span>
                  {canEdit && (
                    <DeleteFeeEntryButton
                      storeId={storeId}
                      effectiveFromKey={e.effectiveFromKey}
                      disabled={entries.length <= 1}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canEdit && (
        <form action={action} className="space-y-4 border-t border-border pt-4">
          <p className="text-sm font-medium">New fee from…</p>

          {state.error && (
            <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
              Fee saved. Only orders from that date onward use the new value.
            </p>
          )}

          <input type="hidden" name="storeId" value={storeId} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelCls}>Effective from</label>
              <input
                name="effectiveFromKey"
                type="date"
                min={importStartDateKey ?? undefined}
                defaultValue={today}
                className={inputCls}
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                E.g. the commission changed today — pick today’s date. Earlier
                days keep the previous fee.
              </p>
            </div>
            <div>
              <label className={labelCls}>Percent (%)</label>
              <DecimalInput
                name="processingPercent"
                placeholder="1.5"
                defaultValue={defaultProcessingPercent}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Fixed per order</label>
              <DecimalInput
                name="processingFixed"
                placeholder="0.30"
                defaultValue={defaultProcessingFixed}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>
                Extra external gateway fee (%)
              </label>
              <DecimalInput
                name="transactionFeePercent"
                placeholder="0"
                defaultValue={defaultTransactionFeePercent}
                className={inputCls}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save new fee"}
          </button>
        </form>
      )}
    </div>
  );
}
