"use client";

import { useState, useTransition } from "react";
import { Stethoscope } from "lucide-react";
import { diagnoseGoogleAdAccountAction } from "@/app/(app)/anuncios/ad-account-actions";

export function DiagnoseGoogleAdAccountButton({
  accountId,
  onDone,
}: {
  accountId: string;
  onDone?: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError("");
          start(async () => {
            const res = await diagnoseGoogleAdAccountAction(accountId);
            if (res.error) {
              setError(res.error);
              return;
            }
            onDone?.();
          });
        }}
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        title="Testar Gmail, token, MCC e Customer ID na API"
      >
        <Stethoscope className="h-3.5 w-3.5" />
        {pending ? "A testar…" : "Diagnosticar API"}
      </button>
      {error && <p className="mt-1 text-xs text-negative">{error}</p>}
    </div>
  );
}
