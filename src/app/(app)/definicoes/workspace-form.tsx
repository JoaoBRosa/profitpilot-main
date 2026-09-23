"use client";

import { useActionState } from "react";
import { updateWorkspaceAction, type SettingsState } from "./actions";
import { DecimalInput } from "@/components/decimal-input";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

export type WorkspaceValues = {
  name: string;
  baseCurrency: string;
  taxReservePercent: number;
  netMarginMin: number;
  refundRateMax: number;
  chargebackRateMax: number;
  refundWindowDays: number;
  poasMin: number;
  monthlyRevenueGoal: number;
  monthlyProfitGoal: number;
};

export function WorkspaceForm({
  values,
  canEdit,
}: {
  values: WorkspaceValues;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    updateWorkspaceAction,
    {},
  );

  return (
    <form action={action} className="space-y-4">
      {state.error && (
        <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
          Settings saved.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Workspace name</label>
          <input name="name" defaultValue={values.name} disabled={!canEdit} className={inputCls} data-sensitive />
        </div>
        <div>
          <label className={labelCls}>Base currency</label>
          <input
            name="baseCurrency"
            defaultValue={values.baseCurrency}
            maxLength={3}
            disabled={!canEdit}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Tax reserve (%)</label>
          <DecimalInput
            name="taxReservePercent"
            defaultValue={values.taxReservePercent}
            disabled={!canEdit}
            className={inputCls}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Policy applied to each store’s treasury. Starting balance is set
            per store.
          </p>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Targets / alerts</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Min. margin (%)</label>
            <DecimalInput
              name="netMarginMin"
              defaultValue={values.netMarginMin}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Max. refund rate (%)</label>
            <DecimalInput
              name="refundRateMax"
              defaultValue={values.refundRateMax}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Max. chargeback (%)</label>
            <DecimalInput
              name="chargebackRateMax"
              defaultValue={values.chargebackRateMax}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Min. POAS</label>
            <DecimalInput
              name="poasMin"
              defaultValue={values.poasMin}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Refund window (days)</label>
            <DecimalInput
              name="refundWindowDays"
              defaultValue={values.refundWindowDays}
              disabled={!canEdit}
              className={inputCls}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Days until a day’s profit is considered consolidated.
            </p>
          </div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Monthly targets (dashboard)</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Revenue target (month)</label>
            <DecimalInput
              name="monthlyRevenueGoal"
              defaultValue={values.monthlyRevenueGoal}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Profit target (month)</label>
            <DecimalInput
              name="monthlyProfitGoal"
              defaultValue={values.monthlyProfitGoal}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Leave at 0 to hide. MTD progress on daily snapshots.
        </p>
      </div>

      {canEdit && (
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      )}
    </form>
  );
}
