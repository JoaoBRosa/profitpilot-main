"use client";

import { useActionState, useEffect, useState } from "react";
import {
  clearAllAdSpendAction,
  type AdSpendState,
} from "@/app/(app)/anuncios/actions";

const CONFIRM = "DELETE AD SPEND";

export function ClearAdSpendPanel({ onCleared }: { onCleared?: () => void }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [state, action, pending] = useActionState<AdSpendState, FormData>(
    clearAllAdSpendAction,
    {},
  );

  useEffect(() => {
    if (state.ok) {
      setOpen(false);
      setConfirm("");
      onCleared?.();
    }
  }, [state.ok, state.deleted, onCleared]);

  return (
    <div className="rounded-lg border border-negative/30 bg-negative/5 p-4">
      <p className="text-sm font-medium">Clear all ad spend</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Removes every daily spend and CTR in this workspace. Shopify orders,
        COGS, and other P&L lines stay. This cannot be undone.
      </p>
      {state.ok && (
        <p className="mt-2 text-xs text-positive">
          Cleared {state.deleted ?? 0} ad-spend record
          {(state.deleted ?? 0) === 1 ? "" : "s"}.
        </p>
      )}
      {state.error && (
        <p className="mt-2 text-xs text-negative">{state.error}</p>
      )}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-lg border border-negative/40 px-3 py-1.5 text-xs font-medium text-negative hover:bg-negative/10"
        >
          Clear ad spend…
        </button>
      ) : (
        <form action={action} className="mt-3 space-y-2">
          <label className="block text-xs font-medium">
            Type {CONFIRM} to confirm
            <input
              name="confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending || confirm !== CONFIRM}
              className="rounded-lg bg-negative px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {pending ? "Clearing…" : "Delete all ad spend"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setConfirm("");
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
