"use client";

import { useActionState, useMemo, useState } from "react";
import {
  updateStoreSettingsAction,
  type SettingsState,
} from "./actions";
import { RemoveBankrollForm } from "./remove-bankroll-form";
import { listSessionCountryOptions } from "@/lib/shopify-countries";
import { Sensitive } from "@/components/privacy-mode";
import { DecimalInput } from "@/components/decimal-input";
import {
  COGS_MODES,
  COGS_MODE_LABELS,
  COGS_INPUT_CURRENCIES,
  type CogsMode,
} from "@/lib/cogs-modes";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
const labelCls = "mb-1 block text-sm font-medium";

export type StoreValues = {
  id: string;
  name: string;
  shopDomain: string;
  displayUrl: string;
  currency: string;
  status: "active" | "paused" | "archived";
  autoSync: boolean;
  freeShipping: boolean;
  startingBalance: number;
  startingBalanceDate: string;
  /** Códigos ISO selected; vazio = todos os países. */
  analyticsSessionCountries: string[];
  /** True quando já há order noutro país de sessões — COGS day a partir dessa data. */
  forceDayCogs: boolean;
  cogsDayFromKey?: string | null;
  cogsMode: CogsMode;
  cogsPercent: number | null;
  /** When true, the COGS % already includes the EU fee — don’t add it again. */
  cogsPercentIncludesEuFee: boolean;
  /** 0–100; 100 = all of this store’s net profit counts in the P&L. */
  profitSharePercent: number;
  cogsInputCurrency: string;
  externalGatewayPayoutBusinessDays: number | null;
};

function currencySymbol(currency: string) {
  try {
    return (
      new Intl.NumberFormat("en-US", { style: "currency", currency })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency
    );
  } catch {
    return currency;
  }
}

export function StoreSettingsForm({
  store,
  baseCurrency,
  canEdit,
  globalSyncLabel,
}: {
  store: StoreValues;
  /** Currency base do workspace — saldo inicial é sempre nesta moeda (ex. EUR). */
  baseCurrency: string;
  canEdit: boolean;
  globalSyncLabel: string;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(
    updateStoreSettingsAction,
    {},
  );
  const bankrollSymbol = currencySymbol(baseCurrency);
  const storeCurrency = store.currency.toUpperCase();
  const baseCur = baseCurrency.toUpperCase();
  const bankrollDiffersFromStore = storeCurrency !== baseCur;
  const countryOptions = listSessionCountryOptions();
  const [selectedCountries, setSelectedCountries] = useState<string[]>(
    store.analyticsSessionCountries,
  );
  const [cogsMode, setCogsMode] = useState<CogsMode>(store.cogsMode);
  const [cogsPercent, setCogsPercent] = useState<string>(
    store.cogsPercent != null
      ? String(store.cogsPercent).replace(".", ",")
      : "",
  );
  const [profitSharePercent, setProfitSharePercent] = useState<string>(
    String(store.profitSharePercent ?? 100).replace(".", ","),
  );
  const [cogsPercentIncludesEuFee, setCogsPercentIncludesEuFee] = useState(
    Boolean(store.cogsPercentIncludesEuFee),
  );
  const multiCountry = selectedCountries.length > 1;
  const forceDayCogs =
    store.forceDayCogs && multiCountry && cogsMode !== "percent";
  const effectiveCogsMode = forceDayCogs ? "day" : cogsMode;

  const selectedLabels = useMemo(() => {
    const map = new Map(countryOptions.map((c) => [c.code, c.label]));
    return selectedCountries.map((code) => map.get(code) ?? code);
  }, [countryOptions, selectedCountries]);

  function toggleCountry(code: string) {
    setSelectedCountries((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      return [...prev, code].sort((a, b) => a.localeCompare(b));
    });
  }

  return (
    <div className="space-y-4">
    <form action={action} className="space-y-4 rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
      <input type="hidden" name="storeId" value={store.id} />
      {selectedCountries.map((code) => (
        <input
          key={code}
          type="hidden"
          name="analyticsSessionCountries"
          value={code}
        />
      ))}
      <input type="hidden" name="cogsMode" value={effectiveCogsMode} />

      <div className="flex items-center justify-end gap-3">
        {state.ok && <span className="text-xs text-positive">Saved</span>}
        {state.error && <span className="text-xs text-negative">{state.error}</span>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Name</label>
          <input name="name" defaultValue={store.name} disabled={!canEdit} className={inputCls} data-sensitive />
        </div>
        <div>
          <label className={labelCls}>Status</label>
          <select
            name="status"
            defaultValue={store.status}
            disabled={!canEdit}
            className={inputCls}
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="archived">Archived</option>
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Archived: hidden from the selector and consolidated metrics.
            History is kept — reactivate to count it again.
          </p>
        </div>
        <div className="sm:col-span-2">
          <label className={labelCls}>Store public URL</label>
          <input
            name="displayUrl"
            type="text"
            defaultValue={store.displayUrl}
            disabled={!canEdit}
            className={inputCls}
            data-sensitive
            placeholder="mystore.com"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            .com domain — dashboard and reports. API connection:{" "}
            <Sensitive as="span">{store.shopDomain}</Sensitive>
          </p>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">
          Shopify sessions{" "}
          <span className="text-muted-foreground">(funnel)</span>
        </p>
        <p className="mb-2 text-xs text-muted-foreground">
          Countries used for session metrics, ATC %, checkout % and CVR.
          Empty = worldwide. With multiple countries, the report splits the funnel
          by country.
        </p>
        <label className={labelCls}>Session countries</label>
        {selectedCountries.length === 0 ? (
          <p className="mb-2 text-xs text-muted-foreground">
            None selected — all countries (worldwide).
          </p>
        ) : (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {selectedLabels.map((label, i) => (
              <span
                key={selectedCountries[i]}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-0.5 text-xs"
              >
                {label}
                {canEdit && (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => toggleCountry(selectedCountries[i]!)}
                    aria-label={`Remove ${label}`}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-background p-2">
          {countryOptions.map((c) => {
            const checked = selectedCountries.includes(c.code);
            return (
              <label
                key={c.code}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!canEdit}
                  onChange={() => toggleCountry(c.code)}
                  className="h-4 w-4 rounded border-border"
                />
                <span data-sensitive>{c.label}</span>
                <span className="text-xs text-muted-foreground">{c.code}</span>
              </label>
            );
          })}
        </div>
        {multiCountry && !forceDayCogs && (
          <p className="mt-2 text-xs text-muted-foreground">
            You can keep automatic COGS. Only when an order appears in
            the new country does it switch to manual-by-day from that day —
            earlier days keep the automatic COGS already recorded.
          </p>
        )}
        {forceDayCogs && (
          <p className="mt-2 text-xs text-muted-foreground">
            An order already exists in another session country
            {store.cogsDayFromKey
              ? ` (since ${store.cogsDayFromKey})`
              : ""}
            — from that date COGS is manual by day; earlier
            automatic history is kept.
          </p>
        )}
      </div>

      <div>
        <p className="text-sm font-medium">Costs (COGS)</p>
        <p className="mb-2 text-xs text-muted-foreground">
          Choose how you fill in COGS for this store. You can change this after
          initial setup.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>COGS mode</label>
            <select
              value={effectiveCogsMode}
              disabled={!canEdit}
              onChange={(e) => setCogsMode(e.target.value as CogsMode)}
              className={inputCls}
            >
              {COGS_MODES.map((m) => (
                <option
                  key={m}
                  value={m}
                  disabled={forceDayCogs && m !== "day" && m !== "percent"}
                >
                  {COGS_MODE_LABELS[m]}
                </option>
              ))}
            </select>
            {forceDayCogs && (
              <p className="mt-1 text-xs text-muted-foreground">
                Automatic COGS is locked to “By day” because there are sales in
                another session country. You can still switch to “Percent of
                revenue” and type a COGS %.
              </p>
            )}
            <div className="mt-3">
              <label className={labelCls}>
                % of revenue used as COGS
              </label>
              <div className="relative">
                <DecimalInput
                  name={store.cogsPercent != null ? undefined : "cogsPercent"}
                  value={cogsPercent}
                  disabled={!canEdit || store.cogsPercent != null}
                  onChange={(e) => {
                    setCogsPercent(e.target.value);
                    if (e.target.value.trim()) setCogsMode("percent");
                  }}
                  className={inputCls}
                  placeholder="e.g. 30 or 30,5"
                />
                {store.cogsPercent != null && (
                  <input type="hidden" name="cogsPercent" value={cogsPercent} />
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {store.cogsPercent != null
                  ? "This is the current %. To use a different structure from a date, including a past date, use the cost structure history below. Earlier orders keep their own period."
                  : "Type a number to use COGS as this % of each order’s gross revenue (before refunds). Leave empty if you use Shopify, variant, order or by-day COGS instead."}
              </p>
              {(effectiveCogsMode === "percent" || cogsPercent.trim() !== "") && (
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input
                    name="cogsPercentIncludesEuFee"
                    type="checkbox"
                    checked={cogsPercentIncludesEuFee}
                    disabled={!canEdit || store.cogsPercent != null}
                    onChange={(e) => setCogsPercentIncludesEuFee(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border"
                  />
                  {store.cogsPercent != null && cogsPercentIncludesEuFee && (
                    <input type="hidden" name="cogsPercentIncludesEuFee" value="on" />
                  )}
                  <span>
                    This % already includes the EU fee per order
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Tick if your supplier quote already covers Win-Win. Leave
                      off to add the dated EU fee (€3 until 31 Oct 2026, €5 from
                      1 Nov) on EU destinations as its own P&amp;L line.
                    </span>
                  </span>
                </label>
              )}
            </div>
          </div>
          <div>
            <label className={labelCls}>Input currency</label>
            <select
              name="cogsInputCurrency"
              defaultValue={store.cogsInputCurrency}
              disabled={!canEdit}
              className={inputCls}
            >
              {COGS_INPUT_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              USD converts to the workspace base currency on the dashboard.
            </p>
          </div>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">Your ownership of profit</p>
        <p className="mb-2 text-xs text-muted-foreground">
          You always book <strong className="font-medium">100% of costs</strong>{" "}
          (COGS, ads, fees, expenses, chargebacks). Change this percent when you
          only own part of the profit. A partner only gets a cut on profit days
          — if the store loses money, the full loss stays yours. Revenue, ads
          and cash stay at 100% so you can still run the store.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Your share of profit (%)</label>
            <div className="relative">
              <DecimalInput
                name="profitSharePercent"
                value={profitSharePercent}
                disabled={!canEdit}
                onChange={(e) => setProfitSharePercent(e.target.value)}
                className={inputCls}
                placeholder="100"
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              100 = fully yours. 50 = you keep half the profit after costs.
              Commas work (e.g. 33,3).
            </p>
            {(() => {
              const raw = profitSharePercent.trim().replace(",", ".");
              const n = Number(raw);
              const pct =
                raw !== "" && Number.isFinite(n)
                  ? Math.min(100, Math.max(0, n))
                  : 100;
              if (pct >= 99.999) return null;
              const keep = (1000 * pct) / 100;
              const keepFmt = keep.toLocaleString("pt-PT", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              });
              return (
                <p className="mt-2 rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
                  Example at {String(pct).replace(".", ",")}%: a €1.000 profit
                  day books €{keepFmt} in your P&amp;L. An €800 loss day books
                  the full −€800 (you take all the costs).
                </p>
              );
            })()}
          </div>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">
          Treasury{" "}
          <span className="text-muted-foreground">(per store)</span>
        </p>
        <p className="mb-2 text-xs text-muted-foreground">
          Only fill this in if you deposited new money into this store. If it started with profit
          from other stores, leave 0 — avoids duplicating bankroll in the consolidated view. Workspace
          base currency ({baseCur}). Later top-ups:{" "}
          <a href="#capital-negocio" className="font-medium text-accent hover:underline">
            Capital in the business
          </a>
          .
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Starting balance ({bankrollSymbol})</label>
            <DecimalInput
              name="startingBalance"
              defaultValue={store.startingBalance}
              disabled={!canEdit}
              className={inputCls}
              data-sensitive
            />
            {bankrollDiffersFromStore && (
              <p className="mt-1 text-xs text-muted-foreground">
                In {baseCur}, not the store currency ({storeCurrency}). E.g. what
                you had in the payout account in euros.
              </p>
            )}
          </div>
          <div>
            <label className={labelCls}>Balance date</label>
            <input
              name="startingBalanceDate"
              type="date"
              defaultValue={store.startingBalanceDate}
              disabled={!canEdit}
              className={inputCls}
            />
          </div>
        </div>
        <div className="mt-4">
          <label className={labelCls}>
            External gateway payout (business days)
          </label>
          <input
            name="externalGatewayPayoutBusinessDays"
            type="number"
            min={0}
            max={60}
            step={1}
            defaultValue={
              store.externalGatewayPayoutBusinessDays != null
                ? store.externalGatewayPayoutBusinessDays
                : ""
            }
            disabled={!canEdit}
            className={inputCls}
            placeholder="Disabled"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            For Multibanco, PayPal or another gateway outside Shopify Payments:
            how many business days (Mon–Fri) after each{" "}
            <strong className="font-medium">paid</strong> order the money lands in
            the account. You can use this on stores that also have Shopify Payments — the app
            splits automatically (Shopify payouts vs. PayPal/MB orders).
            Leave empty if you only use Shopify Payments.
          </p>
        </div>
        {canEdit &&
          (store.startingBalance !== 0 || Boolean(store.startingBalanceDate)) && (
            <p className="mt-3 text-xs text-muted-foreground">
              To remove the starting balance, use the “Remove bankroll” block below
              this form.
            </p>
          )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="text-sm text-muted-foreground">
            Global automatic sync: every {globalSyncLabel}. A single Vercel
            request syncs all active stores (you can force a manual
            sync on the Stores page).
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            name="autoSync"
            type="checkbox"
            defaultChecked={store.autoSync}
            disabled={!canEdit}
            className="h-4 w-4 rounded border-border"
          />
          Include this store in automatic sync
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            name="freeShipping"
            type="checkbox"
            defaultChecked={store.freeShipping}
            disabled={!canEdit}
            className="h-4 w-4 rounded border-border"
          />
          I offer free shipping (don’t count Shopify shipping on the P&amp;L —
          it stays 0 in profit)
        </label>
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
    {canEdit &&
      (store.startingBalance !== 0 || Boolean(store.startingBalanceDate)) && (
        <RemoveBankrollForm storeId={store.id} />
      )}
    </div>
  );
}
