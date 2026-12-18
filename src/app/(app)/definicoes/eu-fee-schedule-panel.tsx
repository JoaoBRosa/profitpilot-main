"use client";

import { useActionState, useState } from "react";
import {
  addEuFeeScheduleEntryAction,
  deleteEuFeeScheduleEntryAction,
  updateEuFeeScheduleEntryAction,
  type EuFeeScheduleState,
} from "./eu-fee-schedule-actions";
import type { EuFeeScheduleEntryView } from "@/lib/eu-fee-schedule";
import { DecimalInput } from "@/components/decimal-input";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

function DeleteEuFeeEntryButton({
  storeId,
  effectiveFromKey,
  disabled,
}: {
  storeId: string;
  effectiveFromKey: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<EuFeeScheduleState, FormData>(
    deleteEuFeeScheduleEntryAction,
    {},
  );
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !confirm(
            "Remove this EU fee row? Days in that period will use the previous fee. No orders are deleted.",
          )
        ) {
          e.preventDefault();
        }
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

function EditEuFeeEntryForm({
  storeId,
  entry,
  importStartDateKey,
}: {
  storeId: string;
  entry: EuFeeScheduleEntryView;
  importStartDateKey: string | null;
}) {
  const [state, action, pending] = useActionState<EuFeeScheduleState, FormData>(
    updateEuFeeScheduleEntryAction,
    {},
  );
  const [amount, setAmount] = useState(
    String(entry.feePerOrderEur).replace(".", ","),
  );
  const [startKey, setStartKey] = useState(entry.effectiveFromKey);

  return (
    <form
      action={action}
      className="mt-3 space-y-3 rounded-lg border border-border bg-muted/20 p-3"
    >
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="effectiveFromKey" value={entry.effectiveFromKey} />
      <div>
        <label className={labelCls}>Starts on</label>
        <input
          name="nextEffectiveFromKey"
          type="date"
          min={importStartDateKey ?? undefined}
          value={startKey}
          onChange={(e) => setStartKey(e.target.value)}
          className={inputCls}
          required
        />
        <p className="mt-1 text-xs text-muted-foreground">
          You can move this to a day that already happened. Profit and costs for
          those dates update from the new fee. Orders are not rewritten.
        </p>
      </div>
      <div>
        <label className={labelCls}>EU fee per paid order (€)</label>
        <DecimalInput
          name="feePerOrderEur"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={inputCls}
          required
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save and update this period"}
      </button>
      {state.error && <p className="text-xs text-negative">{state.error}</p>}
      {state.ok && (
        <p className="text-xs text-positive">
          Updated. Profit and costs for this period now use the new fee.
        </p>
      )}
    </form>
  );
}

export function EuFeeSchedulePanel({
  storeId,
  canEdit,
  importStartDateKey,
  entries,
  currentLabel,
}: {
  storeId: string;
  canEdit: boolean;
  importStartDateKey: string | null;
  entries: EuFeeScheduleEntryView[];
  currentLabel: string;
}) {
  const [state, action, pending] = useActionState<EuFeeScheduleState, FormData>(
    addEuFeeScheduleEntryAction,
    {},
  );
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="mb-4">
        <p className="text-sm font-medium">EU customs fee history</p>
        <p className="text-xs text-muted-foreground">
          The Win-Win fee is €3 per paid EU order until 31 October 2026, then €5
          from 1 November 2026 onwards. You can add or edit amounts on past
          dates. Profit uses the fee that applied on each sale day. Orders are
          not deleted.
        </p>
        <p className="mt-2 text-sm">
          Current fee:{" "}
          <span className="font-medium tabular-nums">{currentLabel}</span>
        </p>
      </div>

      {entries.length > 0 && (
        <div className="mb-4 rounded-lg border border-border">
          <div className="border-b border-border px-4 py-2">
            <p className="text-xs font-medium text-muted-foreground">
              Fees by date
            </p>
          </div>
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <li key={e.effectiveFromKey} className="px-4 py-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular-nums text-muted-foreground">
                    {e.rangeLabel}
                    {e.isLatest ? (
                      <span className="ml-2 text-xs font-medium text-accent">
                        current
                      </span>
                    ) : null}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-medium tabular-nums">{e.label}</span>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingKey((k) =>
                              k === e.effectiveFromKey ? null : e.effectiveFromKey,
                            )
                          }
                          className="text-xs font-medium text-accent hover:underline"
                        >
                          {editingKey === e.effectiveFromKey ? "Close" : "Edit"}
                        </button>
                        <DeleteEuFeeEntryButton
                          storeId={storeId}
                          effectiveFromKey={e.effectiveFromKey}
                          disabled={entries.length <= 1}
                        />
                      </>
                    )}
                  </div>
                </div>
                {canEdit && editingKey === e.effectiveFromKey && (
                  <EditEuFeeEntryForm
                    storeId={storeId}
                    entry={e}
                    importStartDateKey={importStartDateKey}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canEdit && (
        <form action={action} className="space-y-4 border-t border-border pt-4">
          <p className="text-sm font-medium">New EU fee</p>
          <p className="text-xs text-muted-foreground">
            Example: keep €3 until 31 October, then €5 from 1 November onwards.
            You can pick dates in the past.
          </p>

          {state.error && (
            <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
              EU fee saved. Profit for that date range now uses the new amount.
            </p>
          )}

          <input type="hidden" name="storeId" value={storeId} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls}>From date</label>
              <input
                name="effectiveFromKey"
                type="date"
                min={importStartDateKey ?? undefined}
                defaultValue={today}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>
                To date{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <input
                name="effectiveUntilKey"
                type="date"
                min={importStartDateKey ?? undefined}
                className={inputCls}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Leave empty to apply from the start date onwards. If you set an
                end date, the previous fee resumes the next day.
              </p>
            </div>
            <div>
              <label className={labelCls}>EU fee per paid order (€)</label>
              <DecimalInput
                name="feePerOrderEur"
                placeholder="5"
                defaultValue="5"
                className={inputCls}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save EU fee"}
          </button>
        </form>
      )}
    </div>
  );
}
