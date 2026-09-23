import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser, listStoreWritableWorkspaces } from "@/lib/auth";
import { AddStoreForm } from "../add-store-form";

export const metadata: Metadata = { title: "Add store" };

export default async function NovaStorePage() {
  const user = await getCurrentUser();
  const workspaces = user
    ? await listStoreWritableWorkspaces(user.id)
    : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href="/lojas"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to stores
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Add store
        </h1>
        <p className="text-sm text-muted-foreground">
          Connect a Shopify store with the Client ID and Client secret of your app
          (Dev Dashboard). Choose the workspace the store belongs to.
        </p>
      </div>

      <AddStoreForm
        workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
        defaultWorkspaceId={user?.workspaceId ?? ""}
      />
    </div>
  );
}
