"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Globe, Loader2 } from "lucide-react";
import { EU_CUSTOMS_FEE_EFFECTIVE_FROM } from "@/lib/eu-category-fees-types";
import {
  backfillOrderShippingCountriesAction,
  type StoreDataState,
} from "@/app/(app)/definicoes/store-data-actions";

export function ShippingCountriesBackfillPanel({
  storeId,
  missingCountryOrders,
}: {
  storeId: string;
  missingCountryOrders: number;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<StoreDataState, FormData>(
    backfillOrderShippingCountriesAction,
    {},
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  if (missingCountryOrders <= 0) return null;

  return (
    <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-2">
        <Globe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Missing shipping countries</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {missingCountryOrders} order
            {missingCountryOrders === 1 ? " is" : "s are"} missing a country (since{" "}
            {EU_CUSTOMS_FEE_EFFECTIVE_FROM}). Without a country we don’t count the EU fee
            on those sales. Regular sync fills this in automatically in batches — use
            this button only if you want to force it now, without waiting for the next sync.
          </p>
        </div>
      </div>

      <form action={action} className="mt-4">
        <input type="hidden" name="storeId" value={storeId} />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted/50 disabled:opacity-60"
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          Update shipping countries
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          Only fetches the country from Shopify — doesn’t reimport orders or change COGS,
          fees or costs already saved.
        </p>
        {state.error && (
          <p className="mt-2 text-sm text-negative">{state.error}</p>
        )}
        {state.message && (
          <p className="mt-2 text-sm text-positive">{state.message}</p>
        )}
      </form>
    </div>
  );
}
