"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { Pencil, Trash2, X } from "lucide-react";
import type { OtherIncomeRow } from "@/lib/other-income";
import {
  addOtherIncomeAction,
  deleteOtherIncomeAction,
  updateOtherIncomeAction,
  type OtherIncomeActionState,
} from "@/app/(app)/financas/other-income-actions";
import { Sensitive } from "@/components/privacy-mode";
import { DecimalInput } from "@/components/decimal-input";
import {
  EXPENSE_FREQUENCIES,
  expenseFrequencyLabel,
  type ExpenseFrequency,
} from "@/lib/expense-constants";
import {
  OTHER_INCOME_CATEGORIES,
  otherIncomeCategoryLabel,
  type OtherIncomeCategory,
} from "@/lib/other-income-constants";
import { expenseAppliesInPeriod } from "@/lib/expense-proration";
import type { PeriodDateKeys } from "@/lib/period-date-keys";
import { cn } from "@/lib/utils";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

type StoreOption = { id: string; name: string };

type IncomeFormValues = {
  name: string;
  category: OtherIncomeCategory;
  storeId: string;
  amount: number;
  currency: string;
  frequency: ExpenseFrequency;
  startDateKey: string;
  endDateKey: string;
};

type FrequencyFilter = "all" | ExpenseFrequency;

export function OtherIncomePanel({
  rows,
  stores,
  canEdit,
  baseCurrency,
  periodFilter,
}: {
  rows: OtherIncomeRow[];
  stores: StoreOption[];
  canEdit: boolean;
  baseCurrency: string;
  periodFilter: PeriodDateKeys;
}) {
  const [addState, addAction] = useActionState<OtherIncomeActionState, FormData>(
    addOtherIncomeAction,
    {},
  );
  const [addFormKey, setAddFormKey] = useState(0);
  const [frequencyFilter, setFrequencyFilter] = useState<FrequencyFilter>("all");

  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!addState.ok) return;
    // Remonta o formulário para limpar campos após sucesso (mesmo padrão das despesas).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset do form após action
    setAddFormKey((k) => k + 1);
  }, [addState.ok]);

  const filtered = useMemo(() => {
    return rows.filter((e) => {
      if (frequencyFilter !== "all" && e.frequency !== frequencyFilter) {
        return false;
      }
      return expenseAppliesInPeriod(
        {
          amountBase: e.amountBase,
          frequency: e.frequency,
          startDateKey: e.startDateKey,
          endDateKey: e.endDateKey,
        },
        periodFilter,
      );
    });
  }, [rows, frequencyFilter, periodFilter]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Outras receitas</h2>
        <p className="text-sm text-muted-foreground">
          Créditos, afiliados ou reembolsos de fornecedor — entram no P&L como
          lucro, não como despesa negativa.
        </p>
      </div>

      <IncomeFilterBar
        periodLabel={periodFilter.label}
        frequency={frequencyFilter}
        onFrequencyChange={setFrequencyFilter}
        visibleCount={filtered.length}
        totalCount={rows.length}
      />

      {canEdit && (
        <form
          key={addFormKey}
          action={addAction}
          className="space-y-4 rounded-lg border border-border bg-background p-4"
        >
          <p className="text-sm font-medium">Nova receita</p>

          {addState.error && (
            <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
              {addState.error}
            </p>
          )}
          {addState.ok && (
            <p className="rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
              Receita registada. Entra no lucro do período.
            </p>
          )}

          <IncomeFormFields
            idPrefix="add-income"
            stores={stores}
            baseCurrency={baseCurrency}
            defaultStartDateKey={today}
          />

          <IncomeSubmitButton
            idleLabel="Adicionar receita"
            pendingLabel="A guardar…"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
          />
        </form>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ainda não há outras receitas. O lucro só inclui vendas Shopify até
          adicionares créditos ou receitas extra aqui.
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma receita corresponde ao período ({periodFilter.label}) ou ao
          filtro seleccionado.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-muted-foreground">
                  <th className="pb-2 pr-3">Nome</th>
                  <th className="pb-2 pr-3">Categoria</th>
                  <th className="pb-2 pr-3">Âmbito</th>
                  <th className="pb-2 pr-3 text-right">Valor</th>
                  <th className="pb-2 pr-3">Frequência</th>
                  <th className="pb-2 pr-3">Vigência</th>
                  {canEdit && <th className="pb-2" />}
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <IncomeTableRow
                    key={e.id}
                    row={e}
                    stores={stores}
                    baseCurrency={baseCurrency}
                    canEdit={canEdit}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:hidden">
            {filtered.map((e) => (
              <IncomeMobileCard
                key={e.id}
                row={e}
                stores={stores}
                baseCurrency={baseCurrency}
                canEdit={canEdit}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function IncomeTableRow({
  row,
  stores,
  baseCurrency,
  canEdit,
}: {
  row: OtherIncomeRow;
  stores: StoreOption[];
  baseCurrency: string;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <>
      <tr className="border-t border-border">
        <td className="py-3 pr-3 font-medium">
          <Sensitive>{row.name}</Sensitive>
        </td>
        <td className="py-3 pr-3 text-muted-foreground">{row.categoryLabel}</td>
        <td className="py-3 pr-3 text-muted-foreground">
          <Sensitive>{row.storeName ?? "Workspace"}</Sensitive>
        </td>
        <td className="py-3 pr-3 text-right tabular-nums text-positive">
          <Sensitive>{row.amountBaseFmt}</Sensitive>
          <span className="block text-xs text-muted-foreground">
            {row.amountFmt}
          </span>
        </td>
        <td className="py-3 pr-3">{row.frequencyLabel}</td>
        <td className="py-3 pr-3 text-xs text-muted-foreground">
          {formatVigencia(row.startDateKey, row.endDateKey)}
        </td>
        {canEdit && (
          <td className="py-3 text-right">
            <IncomeRowActions
              incomeId={row.id}
              editing={editing}
              onEdit={() => setEditing(true)}
              onCancelEdit={() => setEditing(false)}
            />
          </td>
        )}
      </tr>
      {editing && canEdit && (
        <tr className="border-t border-border bg-muted/30">
          <td colSpan={7} className="p-4">
            <IncomeEditForm
              row={row}
              stores={stores}
              baseCurrency={baseCurrency}
              onDone={() => setEditing(false)}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function IncomeMobileCard({
  row,
  stores,
  baseCurrency,
  canEdit,
}: {
  row: OtherIncomeRow;
  stores: StoreOption[];
  baseCurrency: string;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <div className="flex items-start justify-between gap-2">
        <Sensitive className="font-medium">{row.name}</Sensitive>
        {canEdit && (
          <IncomeRowActions
            incomeId={row.id}
            editing={editing}
            onEdit={() => setEditing(true)}
            onCancelEdit={() => setEditing(false)}
          />
        )}
      </div>
      {!editing ? (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            {row.categoryLabel} ·{" "}
            <Sensitive>{row.storeName ?? "Workspace"}</Sensitive>
          </p>
          <p className="mt-2 text-sm tabular-nums text-positive">
            <Sensitive>{row.amountBaseFmt}</Sensitive>
            <span className="text-muted-foreground">
              {" "}
              / {row.frequencyLabel.toLowerCase()}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatVigencia(row.startDateKey, row.endDateKey)}
          </p>
        </>
      ) : (
        <div className="mt-3">
          <IncomeEditForm
            row={row}
            stores={stores}
            baseCurrency={baseCurrency}
            onDone={() => setEditing(false)}
          />
        </div>
      )}
    </div>
  );
}

function IncomeEditForm({
  row,
  stores,
  baseCurrency,
  onDone,
}: {
  row: OtherIncomeRow;
  stores: StoreOption[];
  baseCurrency: string;
  onDone: () => void;
}) {
  const [state, action] = useActionState<OtherIncomeActionState, FormData>(
    updateOtherIncomeAction,
    {},
  );

  useEffect(() => {
    if (state.ok) onDone();
  }, [state.ok, onDone]);

  const values: IncomeFormValues = {
    name: row.name,
    category: row.category,
    storeId: row.storeId ?? "",
    amount: Math.abs(row.amount),
    currency: row.currency,
    frequency: row.frequency,
    startDateKey: row.startDateKey,
    endDateKey: row.endDateKey ?? "",
  };

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="incomeId" value={row.id} />
      <p className="text-sm font-medium">Editar receita</p>

      {state.error && (
        <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
          {state.error}
        </p>
      )}

      <IncomeFormFields
        idPrefix={`edit-income-${row.id}`}
        stores={stores}
        baseCurrency={baseCurrency}
        values={values}
      />

      <div className="flex flex-wrap gap-2">
        <IncomeSubmitButton
          idleLabel="Guardar alterações"
          pendingLabel="A guardar…"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function IncomeFilterBar({
  periodLabel,
  frequency,
  onFrequencyChange,
  visibleCount,
  totalCount,
}: {
  periodLabel: string;
  frequency: FrequencyFilter;
  onFrequencyChange: (f: FrequencyFilter) => void;
  visibleCount: number;
  totalCount: number;
}) {
  const chips: { id: FrequencyFilter; label: string }[] = [
    { id: "all", label: "Todas" },
    { id: "one-time", label: "Pontual" },
    { id: "monthly", label: "Mensal" },
    { id: "yearly", label: "Anual" },
  ];

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Filtros</p>
        <p className="text-xs text-muted-foreground">
          {visibleCount} de {totalCount} · {periodLabel}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => onFrequencyChange(chip.id)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
              frequency === chip.id
                ? "border-accent bg-accent/10 text-accent"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function IncomeSubmitButton({
  idleLabel,
  pendingLabel,
  className,
}: {
  idleLabel: string;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingLabel : idleLabel}
    </button>
  );
}

function IncomeFormFields({
  idPrefix,
  stores,
  baseCurrency,
  defaultStartDateKey,
  values,
}: {
  idPrefix: string;
  stores: StoreOption[];
  baseCurrency: string;
  defaultStartDateKey?: string;
  values?: IncomeFormValues;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className={labelCls} htmlFor={`${idPrefix}-name`}>
          Nome
        </label>
        <input
          id={`${idPrefix}-name`}
          name="name"
          required
          maxLength={120}
          placeholder="Ex.: Crédito Google Ads"
          className={inputCls}
          defaultValue={values?.name}
        />
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-category`}>
          Categoria
        </label>
        <select
          id={`${idPrefix}-category`}
          name="category"
          className={inputCls}
          defaultValue={values?.category ?? "other"}
        >
          {OTHER_INCOME_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {otherIncomeCategoryLabel(c)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-store`}>
          Âmbito
        </label>
        <select
          id={`${idPrefix}-store`}
          name="storeId"
          className={inputCls}
          defaultValue={values?.storeId ?? ""}
        >
          <option value="">Todas as lojas (workspace)</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-amount`}>
          Valor
        </label>
        <DecimalInput
          id={`${idPrefix}-amount`}
          name="amount"
          required
          min={0}
          step="0.01"
          className={inputCls}
          defaultValue={values != null ? String(values.amount) : undefined}
        />
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-currency`}>
          Moeda
        </label>
        <select
          id={`${idPrefix}-currency`}
          name="currency"
          className={inputCls}
          defaultValue={
            values?.currency ?? (baseCurrency === "USD" ? "USD" : "EUR")
          }
        >
          <option value="EUR">EUR</option>
          <option value="USD">USD</option>
          <option value="GBP">GBP</option>
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-frequency`}>
          Frequência
        </label>
        <select
          id={`${idPrefix}-frequency`}
          name="frequency"
          className={inputCls}
          defaultValue={values?.frequency ?? "one-time"}
        >
          {EXPENSE_FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {expenseFrequencyLabel(f)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-start`}>
          Desde
        </label>
        <input
          id={`${idPrefix}-start`}
          name="startDateKey"
          type="date"
          required
          defaultValue={values?.startDateKey ?? defaultStartDateKey}
          className={inputCls}
        />
      </div>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-end`}>
          Até (opcional)
        </label>
        <input
          id={`${idPrefix}-end`}
          name="endDateKey"
          type="date"
          defaultValue={values?.endDateKey ?? ""}
          className={inputCls}
        />
      </div>
    </div>
  );
}

function IncomeRowActions({
  incomeId,
  editing,
  onEdit,
  onCancelEdit,
}: {
  incomeId: string;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      {editing ? (
        <button
          type="button"
          onClick={onCancelEdit}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          title="Fechar edição"
        >
          <X className="h-4 w-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onEdit}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Editar receita"
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}
      <DeleteIncomeButton incomeId={incomeId} />
    </div>
  );
}

function DeleteIncomeButton({ incomeId }: { incomeId: string }) {
  const [, action] = useActionState<OtherIncomeActionState, FormData>(
    deleteOtherIncomeAction,
    {},
  );

  return (
    <form action={action}>
      <input type="hidden" name="incomeId" value={incomeId} />
      <DeleteSubmitButton />
    </form>
  );
}

function DeleteSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-negative disabled:opacity-50"
      title="Remover receita"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

function formatVigencia(startDateKey: string, endDateKey: string | null) {
  const start = startDateKey.split("-").reverse().join("/");
  if (!endDateKey) return `${start} – …`;
  return `${start} – ${endDateKey.split("-").reverse().join("/")}`;
}
