"use client";

import { useActionState, useState } from "react";
import { Clock, RefreshCw, Trash2 } from "lucide-react";
import { Sensitive } from "@/components/privacy-mode";
import {
  permanentlyDeleteStoreAction,
  reconfigureStoreImportAction,
  updateStoreTimezoneAction,
  type StoreDataState,
} from "./store-data-actions";
import type { FeeConfig } from "@/lib/fee-schedule";
import { DecimalInput } from "@/components/decimal-input";
import { StoreSyncButton } from "@/components/store-sync-button";

const COMMON_TIMEZONES = [
  "Europe/Lisbon",
  "Atlantic/Azores",
  "Atlantic/Madeira",
  "Europe/Madrid",
  "Europe/Brussels",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/London",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Zurich",
  "Europe/Athens",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "UTC",
] as const;

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-xs font-medium text-muted-foreground";
const btnDanger =
  "inline-flex items-center gap-1.5 rounded-lg border border-negative/40 px-3 py-1.5 text-sm font-medium text-negative hover:bg-negative/10 disabled:opacity-60";

export function StoreDataPanel({
  storeId,
  storeName,
  importStartDate,
  importFloorKey,
  initialFees,
  timezone,
  timezoneSource,
  canEdit,
  canDelete,
}: {
  storeId: string;
  storeName: string;
  importStartDate: string;
  importFloorKey: string;
  initialFees: FeeConfig;
  timezone: string;
  timezoneSource: "shopify" | "manual";
  canEdit: boolean;
  canDelete: boolean;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [ordersResyncAck, setOrdersResyncAck] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [ack, setAck] = useState(false);
  const [tzValue, setTzValue] = useState(
    timezoneSource === "manual" ? timezone : "",
  );

  const [reconfigState, reconfigAction, reconfigPending] = useActionState<
    StoreDataState,
    FormData
  >(reconfigureStoreImportAction, {});

  const [tzState, tzAction, tzPending] = useActionState<
    StoreDataState,
    FormData
  >(updateStoreTimezoneAction, {});

  const [deleteState, deleteAction, deletePending] = useActionState<
    StoreDataState,
    FormData
  >(permanentlyDeleteStoreAction, {});

  const canSubmitDelete = ack && confirmName.trim() === storeName;

  const tzOptions = COMMON_TIMEZONES.includes(
    timezone as (typeof COMMON_TIMEZONES)[number],
  )
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Day timezone</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Choose which timezone days (today, yesterday, periods) are
                counted in. By default it uses Shopify’s timezone; change it if
                you want “today” to match your local calendar.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Current timezone:{" "}
                <span className="font-medium text-foreground">{timezone}</span>{" "}
                {timezoneSource === "manual"
                  ? "(manual)"
                  : "(automatic from Shopify)"}
              </p>
            </div>
          </div>

          <form action={tzAction} className="mt-4 space-y-3">
            <input type="hidden" name="storeId" value={storeId} />

            {tzState.error && (
              <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative">
                {tzState.error}
              </p>
            )}
            {tzState.ok && tzState.message && (
              <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-xs text-positive">
                {tzState.message}
              </p>
            )}

            <div>
              <label className={labelCls}>Timezone</label>
              <select
                name="timezone"
                value={tzValue}
                onChange={(e) => setTzValue(e.target.value)}
                disabled={tzPending}
                className={inputCls}
              >
                <option value="">Automatic (Shopify)</option>
                {tzOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={tzPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
            >
              {tzPending ? "Saving…" : "Save timezone"}
            </button>
          </form>
        </div>
      )}

      {canEdit && (
        <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Reconfigure import</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Fix the start date or initial fees without deleting
                orders. Use “Recalculate fees” to update profit on
                orders already imported.
              </p>
            </div>
          </div>

          <form action={reconfigAction} className="mt-4 space-y-4">
            <input type="hidden" name="storeId" value={storeId} />

            {reconfigState.error && (
              <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-xs text-negative">
                {reconfigState.error}
              </p>
            )}
            {reconfigState.ok && reconfigState.message && (
              <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-xs text-positive">
                {reconfigState.message}
              </p>
            )}

            <div>
              <label className={labelCls}>Import data from</label>
              <input
                name="importStartDate"
                type="date"
                required
                defaultValue={importStartDate}
                max={new Date().toISOString().slice(0, 10)}
                disabled={reconfigPending}
                className={inputCls}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Initial fee applies from {importFloorKey} (updates when you
                save).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Processing (%)</label>
                <DecimalInput
                  name="processingPercent"
                  defaultValue={initialFees.processingPercent}
                  required
                  disabled={reconfigPending}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Fixed / order</label>
                <DecimalInput
                  name="processingFixed"
                  defaultValue={initialFees.processingFixed}
                  required
                  disabled={reconfigPending}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Transaction fee (%)</label>
                <DecimalInput
                  name="transactionFeePercent"
                  defaultValue={initialFees.transactionFeePercent}
                  required
                  disabled={reconfigPending}
                  className={inputCls}
                />
              </div>
            </div>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="recalculateFees"
                defaultChecked
                disabled={reconfigPending}
                className="mt-0.5 h-4 w-4 rounded border-border"
              />
              <span>
                Recalculate fees on all imported orders (recommended
                after correcting %).
              </span>
            </label>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="trimOrdersBeforeDate"
                disabled={reconfigPending}
                className="mt-0.5 h-4 w-4 rounded border-border"
              />
              <span className="text-muted-foreground">
                Remove orders before the new date (optional — only if
                you moved the import date forward).
              </span>
            </label>

            <button
              type="submit"
              disabled={reconfigPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
            >
              {reconfigPending ? "Saving…" : "Save reconfiguration"}
            </button>
          </form>
        </div>
      )}

      {canEdit && (
        <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Reimport orders</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Deletes all orders since {importFloorKey} and fetches them
                again from Shopify with updated financial statuses
                (expired pending, Multibanco payments, etc.). Keeps
                variant COGS, ad spend, sessions, notes and
                store settings. Manual per-order COGS is
                restored after reimport. The EU fee uses the store’s session
                country — you don’t need to reimport for that.
              </p>
            </div>
          </div>

          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={ordersResyncAck}
              onChange={(e) => setOrdersResyncAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border"
            />
            <span className="text-muted-foreground">
              I understand orders will be deleted and reimported —
              this may take a few minutes.
            </span>
          </label>

          <div className="mt-3">
            <StoreSyncButton
              storeId={storeId}
              mode="orders_resync"
              disabled={!ordersResyncAck}
            />
          </div>
        </div>
      )}

      {canDelete && (
        <div className="rounded-lg border border-negative/30 bg-negative/5 p-4 sm:p-5">
          <p className="text-sm font-medium text-negative">Delete store</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Removes the store and <strong className="font-medium text-foreground">all</strong>{" "}
            data in the database: orders, ad spend, COGS, notes,
            payouts, sessions, etc. Irreversible.
          </p>

          {!deleteOpen ? (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className={`${btnDanger} mt-3`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete store permanently
            </button>
          ) : (
            <form action={deleteAction} className="mt-4 space-y-3">
              <input type="hidden" name="storeId" value={storeId} />
              {deleteState.error && (
                <p className="text-xs text-negative">{deleteState.error}</p>
              )}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="acknowledge"
                  value="on"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border"
                />
                <span>
                  I understand that all data for this store will be deleted
                  permanently.
                </span>
              </label>
              <div>
                <label className={labelCls}>
                  Type the store name to confirm:{" "}
                  <Sensitive as="span" className="font-medium text-foreground">
                    {storeName}
                  </Sensitive>
                </label>
                <input
                  name="confirmName"
                  type="text"
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  disabled={deletePending}
                  className={inputCls}
                  data-sensitive
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={deletePending || !canSubmitDelete}
                  className={btnDanger}
                >
                  {deletePending ? "Deleting…" : "Confirm delete"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(false);
                    setConfirmName("");
                    setAck(false);
                  }}
                  className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
