"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Trash2 } from "lucide-react";
import {
  removeTestedCollectionAction,
  saveTestedCollectionAction,
  type TestedCollectionState,
} from "@/app/(app)/anuncios/tested-collection-actions";
import { COLLECTION_PIPELINE_LABEL } from "@/lib/operations-pipeline";
import type { TestCollectionView } from "@/lib/operations";
import { cn } from "@/lib/utils";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";

const OUTCOMES = ["testing", "winner", "failed", "skipped"] as const;

export function TestedCollectionsPanel({
  storeId,
  storeName,
  stores,
  rows,
  canEdit,
  onChanged,
}: {
  storeId?: string | null;
  storeName?: string | null;
  stores: { id: string; name: string }[];
  rows: TestCollectionView[];
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const [addState, addAction] = useActionState<
    TestedCollectionState,
    FormData
  >(saveTestedCollectionAction, {});

  useEffect(() => {
    if (addState.ok) onChanged?.();
  }, [addState.ok, addState.nonce, onChanged]);

  const visible = storeId
    ? rows.filter((r) => r.storeId === storeId)
    : rows;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Coleções testadas</h2>
        <p className="text-sm text-muted-foreground">
          Link da coleção, data do teste e resultado
          {storeName ? ` · ${storeName}` : ""}.
        </p>
      </div>

      {canEdit && (
        <form
          key={addState.nonce ?? 0}
          action={addAction}
          className="space-y-3 rounded-lg border border-border bg-background p-4"
        >
          <p className="text-sm font-medium">Registar teste</p>
          {addState.error && (
            <p className="text-sm text-negative">{addState.error}</p>
          )}
          {addState.ok && (
            <p className="text-sm text-positive">Coleção registada.</p>
          )}
          {!storeId && (
            <label className="block text-sm font-medium">
              Loja
              <select
                name="storeId"
                required
                className={`${inputCls} mt-1`}
                defaultValue={stores[0]?.id ?? ""}
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {storeId && <input type="hidden" name="storeId" value={storeId} />}
          <label className="block text-sm font-medium">
            Link da coleção
            <input
              name="url"
              type="url"
              required
              placeholder="https://loja.myshopify.com/collections/..."
              className={`${inputCls} mt-1`}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Data do teste
              <input
                name="testDate"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
                className={`${inputCls} mt-1`}
              />
            </label>
            <label className="block text-sm font-medium">
              Resultado
              <select
                name="outcome"
                className={`${inputCls} mt-1`}
                defaultValue="testing"
              >
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>
                    {COLLECTION_PIPELINE_LABEL[o]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <SubmitButton label="Adicionar" />
        </form>
      )}

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ainda não há coleções testadas
          {storeId ? " nesta loja" : ""}.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {visible.map((row) => (
            <li key={row.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  {row.url ? (
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all text-sm font-medium text-accent hover:underline"
                    >
                      {row.url}
                    </a>
                  ) : (
                    <p className="text-sm font-medium">{row.name}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {!storeId ? `${row.storeName} · ` : ""}
                    {row.scheduledStartLabel ?? "sem data"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canEdit ? (
                    <OutcomeSelect
                      id={row.id}
                      storeId={row.storeId}
                      url={row.url}
                      testDate={row.scheduledStartDate}
                      status={row.status}
                      onChanged={onChanged}
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {COLLECTION_PIPELINE_LABEL[row.status]}
                    </span>
                  )}
                  {canEdit && (
                    <DeleteButton id={row.id} onChanged={onChanged} />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OutcomeSelect({
  id,
  storeId,
  url,
  testDate,
  status,
  onChanged,
}: {
  id: string;
  storeId: string;
  url: string;
  testDate: string | null;
  status: TestCollectionView["status"];
  onChanged?: () => void;
}) {
  const [state, action] = useActionState<TestedCollectionState, FormData>(
    saveTestedCollectionAction,
    {},
  );

  useEffect(() => {
    if (state.ok) onChanged?.();
  }, [state.ok, onChanged]);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="storeId" value={storeId} />
      {url ? <input type="hidden" name="url" value={url} /> : null}
      {testDate ? <input type="hidden" name="testDate" value={testDate} /> : null}
      <select
        name="outcome"
        defaultValue={status === "queue" ? "testing" : status}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="max-w-[11rem] rounded-md border border-border bg-background px-2 py-1 text-xs"
      >
        {OUTCOMES.map((o) => (
          <option key={o} value={o}>
            {COLLECTION_PIPELINE_LABEL[o]}
          </option>
        ))}
      </select>
      {state.error ? (
        <p className="mt-1 text-xs text-negative">{state.error}</p>
      ) : null}
    </form>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "A guardar…" : label}
    </button>
  );
}

function DeleteButton({
  id,
  onChanged,
}: {
  id: string;
  onChanged?: () => void;
}) {
  const [state, action] = useActionState<TestedCollectionState, FormData>(
    removeTestedCollectionAction,
    {},
  );

  useEffect(() => {
    if (state.ok) onChanged?.();
  }, [state.ok, onChanged]);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className={cn(
          "rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-negative",
        )}
        title="Remover"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </form>
  );
}
