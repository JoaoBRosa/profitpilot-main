"use client";

import { useActionState, useState } from "react";
import {
  addCogsScheduleEntryAction,
  deleteCogsScheduleEntryAction,
  updateCogsScheduleEntryAction,
  type CogsScheduleState,
} from "./cogs-schedule-actions";
import type { CogsScheduleEntryView } from "@/lib/cogs-schedule";
import { DecimalInput } from "@/components/decimal-input";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

function DeleteCogsEntryButton({
  storeId,
  effectiveFromKey,
  disabled,
}: {
  storeId: string;
  effectiveFromKey: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<CogsScheduleState, FormData>(
    deleteCogsScheduleEntryAction,
    {},
  );
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !confirm(
            "Remove this cost structure? Orders in that period will use the previous structure. No orders are deleted.",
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
        title={disabled ? "You can’t remove the only structure." : "Remove"}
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

function EditCogsEntryForm({
  storeId,
  entry,
  importStartDateKey,
}: {
  storeId: string;
  entry: CogsScheduleEntryView;
  importStartDateKey: string | null;
}) {
  const [state, action, pending] = useActionState<CogsScheduleState, FormData>(
    updateCogsScheduleEntryAction,
    {},
  );
  const [percent, setPercent] = useState(
    String(entry.cogsPercent).replace(".", ","),
  );
  const [includesFee, setIncludesFee] = useState(entry.cogsPercentIncludesEuFee);
  const [startKey, setStartKey] = useState(entry.effectiveFromKey);

  return (
    <form action={action} className="mt-3 space-y-3 rounded-lg border border-border bg-muted/20 p-3">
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
          You can move this to a day that already happened. Only orders in the
          affected dates are recalculated.
        </p>
      </div>
      <div>
        <label className={labelCls}>COGS % of revenue</label>
        <DecimalInput
          name="cogsPercent"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
          className={inputCls}
          required
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          name="cogsPercentIncludesEuFee"
          type="checkbox"
          checked={includesFee}
          onChange={(e) => setIncludesFee(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-border"
        />
        <span>This % already includes the EU fee per order</span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save and recalculate this period"}
      </button>
      {state.error && <p className="text-xs text-negative">{state.error}</p>}
      {state.ok && (
        <p className="text-xs text-positive">
          Updated. Profit and costs for this period now use the new structure.
        </p>
      )}
    </form>
  );
}

export function CogsSchedulePanel({
  storeId,
  canEdit,
  importStartDateKey,
  entries,
  currentLabel,
  defaultPercent,
  defaultIncludesEuFee,
}: {
  storeId: string;
  canEdit: boolean;
  importStartDateKey: string | null;
  entries: CogsScheduleEntryView[];
  currentLabel: string;
  defaultPercent: number | null;
  defaultIncludesEuFee: boolean;
}) {
  const [state, action, pending] = useActionState<CogsScheduleState, FormData>(
    addCogsScheduleEntryAction,
    {},
  );
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="mb-4">
        <p className="text-sm font-medium">COGS cost structure history</p>
        <p className="text-xs text-muted-foreground">
          Set one cost structure for a date range, then add another from the day
          a supplier changes. Past dates are allowed. Only orders in that range
          are recalculated. Earlier and later days keep their own structure.
          Orders and other store data are not deleted.
        </p>
        <p className="mt-2 text-sm">
          Current structure:{" "}
          <span className="font-medium tabular-nums">{currentLabel}</span>
        </p>
      </div>

      {entries.length > 0 && (
        <div className="mb-4 rounded-lg border border-border">
          <div className="border-b border-border px-4 py-2">
            <p className="text-xs font-medium text-muted-foreground">
              Structures by date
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
                        <DeleteCogsEntryButton
                          storeId={storeId}
                          effectiveFromKey={e.effectiveFromKey}
                          disabled={entries.length <= 1}
                        />
                      </>
                    )}
                  </div>
                </div>
                {canEdit && editingKey === e.effectiveFromKey && (
                  <EditCogsEntryForm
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
          <p className="text-sm font-medium">New cost structure</p>
          <p className="text-xs text-muted-foreground">
            Example: 35% with the EU fee on top until 30 November, then 37% with
            the EU fee already included from 1 December onwards. You can pick
            dates in the past. The fee amount itself is set in the EU fee
            history (€3 until 31 Oct 2026, €5 from 1 Nov).
          </p>

          {state.error && (
            <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
              Cost structure saved. Only orders in that date range were
              recalculated.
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
                To date <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                name="effectiveUntilKey"
                type="date"
                min={importStartDateKey ?? undefined}
                className={inputCls}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Leave empty to apply from the start date onwards. If you set an
                end date, the previous structure resumes the next day.
              </p>
            </div>
            <div>
              <label className={labelCls}>COGS % of revenue</label>
              <DecimalInput
                name="cogsPercent"
                placeholder="35"
                defaultValue={
                  defaultPercent != null
                    ? String(defaultPercent).replace(".", ",")
                    : ""
                }
                className={inputCls}
                required
              />
            </div>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input
                name="cogsPercentIncludesEuFee"
                type="checkbox"
                defaultChecked={defaultIncludesEuFee}
                className="mt-0.5 h-4 w-4 rounded border-border"
              />
              <span>
                This % already includes the EU fee per order
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Leave off to add the dated EU fee on EU destinations as its
                  own P&amp;L line for this period.
                </span>
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save cost structure"}
          </button>
        </form>
      )}
    </div>
  );
}
