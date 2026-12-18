"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { addStoreAction, type AddStoreState } from "./actions";
import {
  COGS_MODES,
  COGS_MODE_LABELS,
  COGS_INPUT_CURRENCIES,
  type CogsMode,
} from "@/lib/cogs-modes";
import { DecimalInput } from "@/components/decimal-input";
import { SHOPIFY_REQUIRED_SCOPES } from "@/lib/shopify-scopes";

const DEFAULT_PROCESSING_PERCENT = 1.5;
const DEFAULT_TRANSACTION_FEE_PERCENT = 0;

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";
const labelCls = "mb-1 block text-sm font-medium";

const REQUIRED_SCOPES = [...SHOPIFY_REQUIRED_SCOPES];

function ScopesBox() {
  const [copied, setCopied] = useState(false);
  const value = REQUIRED_SCOPES.join(",");

  return (
    <div className="rounded-lg border border-border bg-muted p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Required scopes (permissions)</p>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium hover:bg-muted"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-positive" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {REQUIRED_SCOPES.map((s) => (
          <code
            key={s}
            className="rounded bg-surface px-1.5 py-0.5 text-xs text-foreground"
          >
            {s}
          </code>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Payouts and treasury require{" "}
        <code className="text-foreground">read_shopify_payments_payouts</code>{" "}
        in addition to{" "}
        <code className="text-foreground">read_shopify_payments_accounts</code>.
        After changing scopes, reinstall the app on the store.
      </p>
    </div>
  );
}

export function AddStoreForm({
  workspaces = [],
  defaultWorkspaceId = "",
}: {
  workspaces?: { id: string; name: string }[];
  defaultWorkspaceId?: string;
}) {
  const [state, action, pending] = useActionState<AddStoreState, FormData>(
    addStoreAction,
    {},
  );
  const [bankrollMode, setBankrollMode] = useState<"workspace" | "own">(
    "workspace",
  );
  const [cogsMode, setCogsMode] = useState<CogsMode>("shopify");
  const [cogsPercent, setCogsPercent] = useState("");

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
      <form action={action} className="space-y-4">
        {state.error && (
          <p className="rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
            {state.error}
          </p>
        )}

        {workspaces.length > 0 && (
          <div>
            <label className={labelCls}>Workspace</label>
            <select
              name="workspaceId"
              defaultValue={defaultWorkspaceId}
              className={inputCls}
              data-sensitive
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              The store will only be visible in this workspace.
            </p>
          </div>
        )}

        <div>
          <label className={labelCls}>Store name</label>
          <input name="name" type="text" required className={inputCls} placeholder="North Store" data-sensitive />
        </div>

        <div>
          <label className={labelCls}>Shopify domain</label>
          <input
            name="shopDomain"
            type="text"
            required
            className={inputCls}
            placeholder="mystore.myshopify.com"
            data-sensitive
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Technical .myshopify.com domain — only to connect to the API.
          </p>
        </div>

        <div>
          <label className={labelCls}>Store public URL</label>
          <input
            name="displayUrl"
            type="text"
            required
            className={inputCls}
            placeholder="mystore.com"
            data-sensitive
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Your .com domain — shown on the dashboard and daily reports.
          </p>
        </div>

        <div>
          <label className={labelCls}>Client ID</label>
          <input
            name="clientId"
            type="text"
            required
            autoComplete="off"
            className={inputCls}
            placeholder="64fe8f4a30c5b875e4af396c21cba81b"
            data-sensitive
          />
        </div>

        <div>
          <label className={labelCls}>Client secret</label>
          <input
            name="clientSecret"
            type="password"
            required
            autoComplete="off"
            className={inputCls}
            placeholder="shpss_…"
            data-sensitive
          />
          <p className="mt-1 text-xs text-muted-foreground">
            We generate an access token automatically (valid ~24h, renewed on
            each sync). Credentials are encrypted.
          </p>
        </div>

        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <p className="text-sm font-medium">History and fees</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose from which day you want data and the fees that apply to all
            orders in that period. You can change fees later in
            Settings — days before a change keep the recorded fee.
          </p>

          <div className="mt-4">
            <label className={labelCls}>Import data from</label>
            <input
              name="importStartDate"
              type="date"
              required
              max={new Date().toISOString().slice(0, 10)}
              className={inputCls}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Missing ad spend, daily COGS and metrics count from this
              date. Earlier orders are not imported.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelCls}>Processing (%)</label>
              <DecimalInput
                name="processingPercent"
                defaultValue={DEFAULT_PROCESSING_PERCENT}
                className={inputCls}
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Shopify Payments / gateway
              </p>
            </div>
            <div>
              <label className={labelCls}>Fixed per order</label>
              <DecimalInput
                name="processingFixed"
                defaultValue={0}
                className={inputCls}
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                In the store currency (after connecting)
              </p>
            </div>
            <div>
              <label className={labelCls}>Transaction fee (%)</label>
              <DecimalInput
                name="transactionFeePercent"
                defaultValue={DEFAULT_TRANSACTION_FEE_PERCENT}
                className={inputCls}
                required
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Shopify commission on each sale
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <p className="text-sm font-medium">Starting bankroll</p>
          <p className="mt-1 text-xs text-muted-foreground">
            If this store starts with profit from other stores (without depositing
            new money), choose the workspace bankroll — avoids duplicating balance in
            the consolidated view.
          </p>
          <input type="hidden" name="bankrollMode" value={bankrollMode} />
          <div className="mt-3 inline-flex rounded-lg border border-border p-0.5">
            <button
              type="button"
              aria-pressed={bankrollMode === "workspace"}
              onClick={() => setBankrollMode("workspace")}
              className={
                bankrollMode === "workspace"
                  ? "rounded-md bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent"
                  : "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted"
              }
            >
              Workspace bankroll
            </button>
            <button
              type="button"
              aria-pressed={bankrollMode === "own"}
              onClick={() => setBankrollMode("own")}
              className={
                bankrollMode === "own"
                  ? "rounded-md bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent"
                  : "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted"
              }
            >
              Own bankroll
            </button>
          </div>
          {bankrollMode === "workspace" ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Starting balance = €0. Treasury only counts payouts − this store’s
              costs from the import date.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Starting balance (€)</label>
                <DecimalInput
                  name="startingBalance"
                  defaultValue={0}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label className={labelCls}>Balance date</label>
                <input
                  name="startingBalanceDate"
                  type="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  className={inputCls}
                />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Only if you deposited new money into this store (workspace
                base currency).
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>How will you fill in COGS?</label>
            <select
              name="cogsMode"
              value={cogsMode}
              onChange={(e) => setCogsMode(e.target.value as CogsMode)}
              className={inputCls}
            >
              {COGS_MODES.map((m) => (
                <option key={m} value={m}>
                  {COGS_MODE_LABELS[m]}
                </option>
              ))}
            </select>
            <div className="mt-3">
              <label className={labelCls}>
                % of revenue used as COGS
              </label>
              <DecimalInput
                name="cogsPercent"
                value={cogsPercent}
                onChange={(e) => {
                  setCogsPercent(e.target.value);
                  if (e.target.value.trim()) setCogsMode("percent");
                }}
                className={inputCls}
                placeholder="e.g. 30 or 30,5"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Type a number to use COGS as this % of each sale’s gross
                revenue. Leave empty if you use another COGS mode.
              </p>
              {cogsPercent.trim() !== "" && (
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input
                    name="cogsPercentIncludesEuFee"
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-border"
                  />
                  <span>
                    This % already includes the EU fee per order
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Tick if the quote already covers Win-Win. Leave off to
                      add the dated EU fee (€3 until 31 Oct 2026, €5 from 1
                      Nov) on EU destinations as its own P&amp;L line.
                    </span>
                  </span>
                </label>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              By order, by day or % of revenue: the top products on the
              dashboard switch to units sold.
            </p>
          </div>
          <div>
            <label className={labelCls}>COGS input currency</label>
            <select
              name="cogsInputCurrency"
              defaultValue="EUR"
              className={inputCls}
            >
              {COGS_INPUT_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              If USD, it converts to EUR on the dashboard. Non-EUR stores are
              also converted automatically.
            </p>
          </div>
        </div>

        <div>
          <label className={labelCls}>Your share of profit (%)</label>
          <DecimalInput
            name="profitSharePercent"
            defaultValue="100"
            className={inputCls}
            placeholder="100"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            You always book 100% of costs. Only this percent of <em>profit</em>{" "}
            counts in the P&amp;L. 100 = fully yours. 50 = you keep half after
            costs; losses stay 100% yours. Change this later in Settings → Stores.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            name="freeShipping"
            type="checkbox"
            defaultChecked
            className="h-4 w-4 rounded border-border"
          />
          I offer free shipping (don’t count Shopify shipping on the P&amp;L)
        </label>

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Connecting…" : "Connect store"}
        </button>
      </form>

      <aside className="space-y-4">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm font-medium">
            How to get credentials (Dev Dashboard)
          </p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>In the Shopify Dev Dashboard, create an app.</li>
            <li>In Configuration, enable the Admin API and select all the scopes on the side (including payouts).</li>
            <li>Install the app on your store (same organization as the app).</li>
            <li>If you add scopes later, reinstall the app on the store.</li>
            <li>In Settings → Credentials, copy the Client ID and Client secret.</li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Note: this method (client credentials) only works on stores you own.
            Since 2026 Shopify no longer shows permanent shpat_ tokens.
          </p>
        </div>
        <ScopesBox />
      </aside>
    </div>
  );
}
