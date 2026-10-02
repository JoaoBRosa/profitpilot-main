"use client";

import type { ReactNode } from "react";
import { Sensitive } from "@/components/privacy-mode";
import { SettingsCollapsibleSection } from "@/components/settings-collapsible-section";

const statusLabel: Record<string, string> = {
  active: "Active",
  paused: "Paused",
  archived: "Archived",
};

const statusTone: Record<string, string> = {
  active: "text-positive border-positive/30 bg-positive/10",
  paused: "text-muted-foreground border-border bg-muted",
  archived: "text-muted-foreground border-border bg-muted",
};

export function StoreSettingsBlock({
  storeName,
  displayUrl,
  status,
  profitSharePercent = 100,
  defaultOpen = false,
  children,
}: {
  storeName: string;
  displayUrl: string;
  status: "active" | "paused" | "archived";
  profitSharePercent?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const sharePct = Number.isFinite(profitSharePercent)
    ? Math.min(100, Math.max(0, profitSharePercent))
    : 100;
  const shareLabel = `${String(sharePct).replace(".", ",")}% of profit`;
  return (
    <SettingsCollapsibleSection
      title={<Sensitive>{storeName}</Sensitive>}
      description={
        <>
          <Sensitive>{displayUrl}</Sensitive>
          <span className="mt-0.5 block text-xs">
            You own {shareLabel}
            {sharePct < 100 ? " · you take 100% of costs" : ""}
          </span>
        </>
      }
      defaultOpen={defaultOpen}
      badge={
        <span className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md border px-2 py-0.5 text-xs font-medium ${statusTone[status] ?? statusTone.active}`}
          >
            {statusLabel[status] ?? status}
          </span>
          {sharePct < 100 && (
            <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {shareLabel}
            </span>
          )}
        </span>
      }
    >
      {children}
    </SettingsCollapsibleSection>
  );
}
