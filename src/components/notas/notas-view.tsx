"use client";

import { useState, type ReactNode } from "react";
import { PageTabCard, PageTabs, type PageTab } from "@/components/page-tabs";

export function NotesView({
  scopeName,
  noteCount,
  relatorio,
  novaNote,
  historico,
}: {
  scopeName: string | null;
  noteCount: number;
  relatorio: ReactNode;
  novaNote: ReactNode;
  historico: ReactNode;
}) {
  const tabs: PageTab[] = [
    { id: "relatorio", label: "Report" },
    { id: "nova", label: "New note" },
    {
      id: "historico",
      label: "History",
      badge:
        noteCount > 0 ? (
          <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
            {noteCount}
          </span>
        ) : undefined,
    },
  ];

  const [tab, setTab] = useState("relatorio");

  return (
    <div className="space-y-5">
      <PageTabs
        tabs={tabs}
        active={tab}
        onChange={setTab}
        ariaLabel="Notes sections"
      />

      {tab === "relatorio" && (
        <div className="space-y-4">{relatorio}</div>
      )}

      {tab === "nova" && (
        <PageTabCard>
          <div className="mb-4">
            <h2 className="text-lg font-semibold">New note</h2>
            <p className="text-sm text-muted-foreground">
              {scopeName
                ? `Log scale, mood, or notes for the day in ${scopeName}.`
                : "Log scale, mood, or notes for the day."}
            </p>
          </div>
          {novaNote}
        </PageTabCard>
      )}

      {tab === "historico" && (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="border-b border-border p-4 sm:p-5">
            <h2 className="text-lg font-semibold">History</h2>
            <p className="text-sm text-muted-foreground">
              {scopeName
                ? `Latest notes for ${scopeName}.`
                : "Latest notes in this workspace."}
            </p>
          </div>
          {historico}
        </div>
      )}
    </div>
  );
}
