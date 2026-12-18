"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Receipt } from "lucide-react";
import { EU_CUSTOMS_FEE_EFFECTIVE_FROM } from "@/lib/eu-category-fees-types";
import type { EuCustomsFeeAutoSummary } from "@/lib/eu-category-fees-types";
import { Sensitive } from "@/components/privacy-mode";
import { cn } from "@/lib/utils";

function fmt(v: number, currency: string) {
  try {
    return new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(v);
  } catch {
    return v.toFixed(2);
  }
}

export function EuCustomsFeeAutoPanel({
  summary,
  defaultOpen = false,
}: {
  storeId: string;
  summary: EuCustomsFeeAutoSummary;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-lg border border-border bg-surface">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted/50 sm:p-5"
        aria-expanded={open}
      >
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Receipt className="h-4 w-4 shrink-0 text-muted-foreground" />
            EU customs fee (automatic)
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Win-Win fee per paid EU order — €3 until 31 Oct 2026, then{" "}
            {summary.feePerOrderEur} € from 1 Nov 2026. Own line on P&amp;L
            (not in COGS %). From {summary.effectiveFrom}. Cancelled without
            shipment are corrected on sync.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-sm font-medium text-muted-foreground">
          {open ? (
            <>
              <ChevronUp className="h-4 w-4" />
              <span className="hidden sm:inline">Close</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" />
              <span className="hidden sm:inline">Open</span>
            </>
          )}
        </span>
      </button>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div className="space-y-4 border-t border-border px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            <p className="text-sm text-muted-foreground">
              Counts automatically on paid orders (day report). If they
              are cancelled or refunded{" "}
              <strong className="font-medium text-foreground">without shipment</strong>,
              sync removes the fee. The EU market comes from the{" "}
              <strong className="font-medium text-foreground">session country</strong>{" "}
              in Settings (e.g. Belgium = all eligible paid orders).
              You don’t need to record supplier invoices.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Last 30 days
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  <Sensitive>
                    {fmt(summary.periodFee, summary.baseCurrency)}
                  </Sensitive>
                </p>
                <p className="text-xs text-muted-foreground">
                  {summary.periodEuOrders} EU order{summary.periodEuOrders === 1 ? "" : "s"} ·
                  current fee {summary.feePerOrderEur} €
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Validity
                </p>
                <p className="mt-1 text-sm font-medium">
                  From {EU_CUSTOMS_FEE_EFFECTIVE_FROM}
                </p>
                <p className="text-xs text-muted-foreground">
                  Counts in COGS profit on the sale day
                </p>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Dias recentes com taxa</p>
              {summary.recentDays.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No EU orders yet after {summary.effectiveFrom}.
                </p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {summary.recentDays.map((d) => (
                    <li
                      key={d.dateKey}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium tabular-nums">{d.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.euOrders} order{d.euOrders === 1 ? "" : "s"} UE
                        </p>
                      </div>
                      <p className="font-medium tabular-nums">
                        <Sensitive>{fmt(d.amount, d.baseCurrency)}</Sensitive>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
