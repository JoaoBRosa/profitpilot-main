"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  createWorkspaceAction,
  deleteWorkspaceAction,
  renameWorkspaceAction,
  type WorkspaceActionState,
} from "@/app/(app)/workspaces/actions";
import { Sensitive } from "@/components/privacy-mode";
import type { OwnedWorkspaceRow } from "@/lib/workspaces";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";
const btnPrimary =
  "shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60";
const btnDanger =
  "inline-flex items-center gap-1.5 rounded-lg border border-negative/40 px-3 py-1.5 text-sm font-medium text-negative hover:bg-negative/10 disabled:opacity-60";

function RenameRow({
  workspace,
}: {
  workspace: OwnedWorkspaceRow;
}) {
  const [name, setName] = useState(workspace.name);
  const [state, action, pending] = useActionState<WorkspaceActionState, FormData>(
    renameWorkspaceAction,
    {},
  );

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <label className="block text-xs font-medium text-muted-foreground">
        Name
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
          data-sensitive
          required
        />
        <button
          type="submit"
          disabled={pending || name.trim() === workspace.name}
          className={btnPrimary}
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {state.error && <p className="text-xs text-negative">{state.error}</p>}
      {state.ok && (
        <p className="text-xs text-positive">Name updated.</p>
      )}
    </form>
  );
}

function DeleteWorkspaceBlock({
  workspace,
}: {
  workspace: OwnedWorkspaceRow;
}) {
  const [open, setOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [ack, setAck] = useState(false);
  const [state, action, pending] = useActionState<WorkspaceActionState, FormData>(
    deleteWorkspaceAction,
    {},
  );

  const hasStores = workspace.storeCount > 0;
  const canSubmitDelete =
    !hasStores || (ack && confirmName.trim() === workspace.name);

  return (
    <div className="border-t border-border pt-4">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={btnDanger}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete workspace
        </button>
      ) : (
        <form
          action={action}
          className="space-y-3 rounded-lg border border-negative/30 bg-negative/5 p-3"
        >
          <input type="hidden" name="workspaceId" value={workspace.id} />
          {hasStores ? (
            <>
              <p className="text-sm text-foreground">
                Este workspace tem{" "}
                <strong>
                  {workspace.storeCount}{" "}
                  {workspace.storeCount === 1 ? "store" : "stores"}
                </strong>
                . The stores will be archived and you’ll no longer see them.
              </p>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="acknowledgeDataLoss"
                  value="true"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border"
                />
                <span>
                  I understand that all stores and data in this workspace will
                  be removed from my account.
                </span>
              </label>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Type{" "}
                  <Sensitive as="span">{workspace.name}</Sensitive> to confirm
                </label>
                <input
                  name="confirmName"
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  className={inputCls}
                  autoComplete="off"
                  data-sensitive
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No stores attached — the workspace will be deleted immediately.
            </p>
          )}
          {state.error && (
            <p className="text-sm text-negative">{state.error}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending || !canSubmitDelete}
              className={btnDanger}
            >
              {pending
                ? "Deleting…"
                : hasStores
                  ? "Delete permanently"
                  : "Delete now"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setConfirmName("");
                setAck(false);
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function WorkspaceCard({
  workspace,
  currentWorkspaceId,
}: {
  workspace: OwnedWorkspaceRow;
  currentWorkspaceId: string;
}) {
  const isActive = workspace.id === currentWorkspaceId;

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Sensitive as="p" className="font-medium">
          {workspace.name}
        </Sensitive>
        <div className="flex flex-wrap items-center gap-2">
          {isActive && (
            <span className="rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
              Active
            </span>
          )}
          <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-xs text-muted-foreground">
            {workspace.storeCount === 0
              ? "No stores"
              : `${workspace.storeCount} ${workspace.storeCount === 1 ? "store" : "stores"}`}
          </span>
        </div>
      </div>
      <RenameRow workspace={workspace} />
      <DeleteWorkspaceBlock workspace={workspace} />
    </div>
  );
}

export function OwnedWorkspacesPanel({
  workspaces,
  currentWorkspaceId,
}: {
  workspaces: OwnedWorkspaceRow[];
  currentWorkspaceId: string;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [createState, createAction, creating] = useActionState<
    WorkspaceActionState,
    FormData
  >(createWorkspaceAction, {});

  if (workspaces.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          You can only manage workspaces you own.
        </p>
        <form action={createAction} className="flex flex-col gap-2 sm:flex-row">
          <input
            name="name"
            placeholder="New workspace name"
            className={inputCls}
            required
          />
          <button type="submit" disabled={creating} className={btnPrimary}>
            {creating ? "Creating…" : "Create workspace"}
          </button>
        </form>
        {createState.error && (
          <p className="text-sm text-negative">{createState.error}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {workspaces.map((ws) => (
        <WorkspaceCard
          key={ws.id}
          workspace={ws}
          currentWorkspaceId={currentWorkspaceId}
        />
      ))}

      <div className="rounded-lg border border-dashed border-border p-4">
        {!showCreate ? (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 text-sm font-medium text-accent"
          >
            <Plus className="h-4 w-4" />
            New workspace
          </button>
        ) : (
          <form action={createAction} className="space-y-3">
            {createState.error && (
              <p className="text-sm text-negative">{createState.error}</p>
            )}
            <input
              name="name"
              placeholder="Workspace name"
              className={inputCls}
              required
            />
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={creating} className={btnPrimary}>
                {creating ? "Creating…" : "Create"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
