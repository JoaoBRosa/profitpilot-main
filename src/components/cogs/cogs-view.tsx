"use client";

import { useState, type ReactNode } from "react";
import { PageTabCard, PageTabs, type PageTab } from "@/components/page-tabs";

export function CogsView({
  mode,
  missingCount,
  main,
  csvImport,
  variantTable,
  manualStoreLinks,
}: {
  mode: "order" | "day" | "variant" | "percent" | null;
  missingCount: number;
  main: ReactNode;
  csvImport?: ReactNode;
  variantTable?: ReactNode;
  manualStoreLinks?: ReactNode;
}) {
  if (mode === "order" || mode === "day" || mode === "percent") {
    return <div className="space-y-5">{main}</div>;
  }

  if (mode === null) {
    return (
      <div className="space-y-5">
        {manualStoreLinks ?? (
          <PageTabCard>
            <p className="text-sm text-muted-foreground">
              Select a store in the filter to manage COGS by day or by
              order.
            </p>
          </PageTabCard>
        )}
      </div>
    );
  }

  const tabs: PageTab[] = [
    {
      id: "sem-custo",
      label: "No cost",
      badge:
        missingCount > 0 ? (
          <span className="rounded-md border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">
            {missingCount}
          </span>
        ) : undefined,
    },
    { id: "importar", label: "Import CSV" },
  ];

  const [tab, setTab] = useState("sem-custo");

  return (
    <div className="space-y-5">
      {manualStoreLinks}
      <PageTabs
        tabs={tabs}
        active={tab}
        onChange={setTab}
        ariaLabel="COGS sections"
      />

      {tab === "sem-custo" && (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          {variantTable}
        </div>
      )}

      {tab === "importar" && <PageTabCard>{csvImport}</PageTabCard>}
    </div>
  );
}
