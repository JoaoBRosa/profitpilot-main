"use client";

import { useActionState } from "react";
import { saveDailyNoteAction, type NoteState } from "./actions";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";
const labelCls = "mb-1 block text-sm font-medium";

export type StoreOption = { id: string; name: string };

export function DailyNoteForm({
  stores,
  defaultDate,
  defaultStoreId,
  canEdit,
  embedded = false,
}: {
  stores: StoreOption[];
  defaultDate: string;
  defaultStoreId?: string | null;
  canEdit: boolean;
  embedded?: boolean;
}) {
  const [state, action, pending] = useActionState<NoteState, FormData>(
    saveDailyNoteAction,
    {},
  );

  return (
    <form
      action={action}
      className={
        embedded ? "space-y-4" : "space-y-4 rounded-lg border border-border bg-surface p-5"
      }
    >
      {!embedded && <h2 className="text-lg font-semibold">Note for the day</h2>}
      {state.error && (
        <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
          Note guardada.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Data</label>
          <input
            name="date"
            type="date"
            defaultValue={defaultDate}
            disabled={!canEdit}
            className={inputCls}
            required
          />
        </div>
        <div>
          <label className={labelCls}>Store</label>
          <select
            name="storeId"
            disabled={!canEdit}
            className={inputCls}
            defaultValue={defaultStoreId ?? ""}
            data-sensitive
          >
            <option value="">Todas / workspace</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          name="didScale"
          type="checkbox"
          disabled={!canEdit}
          className="h-4 w-4 rounded border-border"
        />
        I scaled today
      </label>

      <div>
        <label className={labelCls}>Mood do dia</label>
        <select name="mood" disabled={!canEdit} className={inputCls}>
          <option value="">—</option>
          <option value="good">Bom</option>
          <option value="neutral">Normal</option>
          <option value="bad">Mau</option>
        </select>
      </div>

      <div>
        <label className={labelCls}>Notes</label>
        <textarea
          name="text"
          rows={4}
          disabled={!canEdit}
          placeholder="Changes, tests, what worked or didn’t… (shows in NOTES on the daily report)"
          className={inputCls}
          data-sensitive
        />
      </div>

      <fieldset className="space-y-4 rounded-lg border border-border p-4">
        <legend className="px-1 text-sm font-medium">
          Daily report fields
        </legend>
        <p className="text-xs text-muted-foreground">
          Filled in the automatic template in Metrics and Notes (products, collections, issues).
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Tested products</label>
            <input
              name="productsTested"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
          <div>
            <label className={labelCls}>Tested collections</label>
            <input
              name="collectionsTested"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Which collections were already tested</label>
            <input
              name="collectionsTestedList"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
          <div>
            <label className={labelCls}>Next collection to test</label>
            <input
              name="nextCollection"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
          <div>
            <label className={labelCls}>Best-seller collection</label>
            <input
              name="bestSellerCollection"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Main issues</label>
            <input
              name="difficulties"
              type="text"
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
          </div>
        </div>
      </fieldset>

      {canEdit && (
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save note"}
        </button>
      )}
    </form>
  );
}
