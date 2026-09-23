"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  addAdAccountAction,
  discoverGoogleCredentialAction,
  type AdAccountActionState,
} from "@/app/(app)/anuncios/ad-account-actions";
import type { AdAccountRow } from "@/lib/ad-accounts";
import { hrefGoogleOAuthStart } from "@/lib/scope-query";
import { useActionOkOnce } from "@/lib/use-action-ok-once";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";

function formatCid(id: string): string {
  const digits = id.replace(/\D/g, "");
  if (digits.length !== 10) return id;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

type WorkspaceGoogleLogin = { id: string; loginEmail: string };

type DiscoveredAccount = {
  id: string;
  name: string;
  currency: string;
  loginCustomerId?: string;
};

export function GoogleAdsStoreLink({
  storeId,
  canEdit,
  workspaceGoogleLogins,
  googleAdsApiReady,
  googleAccount,
  onChanged,
  embedded = false,
}: {
  storeId: string;
  canEdit: boolean;
  workspaceGoogleLogins: WorkspaceGoogleLogin[];
  googleAdsApiReady: boolean;
  googleAccount?: AdAccountRow;
  onChanged?: () => void;
  embedded?: boolean;
}) {
  const searchParams = useSearchParams();
  const oauthOk = searchParams.get("google_login") === "ok";
  const oauthErr = searchParams.get("oauth_error");
  const googleOAuthStart = hrefGoogleOAuthStart(searchParams, {
    storeId,
    returnTo: "anuncios",
  });
  const [credentialId, setCredentialId] = useState(
    workspaceGoogleLogins[0]?.id ?? "",
  );
  const mccStorageKey = `pp-google-mcc:${storeId}`;
  const [mccId, setMccId] = useState("");
  const [discovered, setDiscovered] = useState<DiscoveredAccount[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [discoverError, setDiscoverError] = useState("");
  const [discoverHint, setDiscoverHint] = useState("");
  const [manualMode, setManualMode] = useState(!googleAdsApiReady);
  const [discovering, startDiscover] = useTransition();

  const [state, action, pending] = useActionState<AdAccountActionState, FormData>(
    addAdAccountAction,
    {},
  );

  useActionOkOnce(state.ok, onChanged);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(mccStorageKey);
      if (saved) setMccId(saved);
    } catch {
      /* private mode */
    }
  }, [mccStorageKey]);

  useEffect(() => {
    if (searchParams.get("google_login") === "ok") {
      onChanged?.();
    }
  }, [searchParams, onChanged]);

  const loginsSignature = useMemo(
    () => workspaceGoogleLogins.map((l) => l.id).join(","),
    [workspaceGoogleLogins],
  );

  useEffect(() => {
    const first = workspaceGoogleLogins[0]?.id ?? "";
    setCredentialId((prev) =>
      prev && workspaceGoogleLogins.some((l) => l.id === prev) ? prev : first,
    );
  }, [workspaceGoogleLogins, loginsSignature]);

  useEffect(() => {
    setManualMode((prev) => (googleAdsApiReady ? prev : true));
  }, [googleAdsApiReady]);

  // Só limpa descoberta quando muda a lista de Gmails (não a cada refetch).
  useEffect(() => {
    setDiscovered([]);
    setSelectedId("");
    setDiscoverError("");
    setDiscoverHint("");
  }, [loginsSignature]);

  if (!canEdit) return null;

  const selected = discovered.find((a) => a.id === selectedId);

  const runDiscover = () => {
    if (!credentialId) return;
    setDiscoverError("");
    setDiscoverHint("");
    setManualMode(false);
    try {
      window.localStorage.setItem(mccStorageKey, mccId.trim());
    } catch {
      /* ignore */
    }
    startDiscover(async () => {
      const res = await discoverGoogleCredentialAction(credentialId, mccId.trim());
      if (res.error) {
        setDiscoverError(res.error);
        setDiscoverHint(res.googleHint ?? "");
        setDiscovered([]);
        setSelectedId("");
        return;
      }
      const accounts = res.google ?? [];
      setDiscoverHint(res.googleHint ?? "");
      setDiscovered(
        accounts.map((a) => ({
          id: a.id,
          name: a.name,
          currency: a.currency,
          loginCustomerId: a.loginCustomerId,
        })),
      );
      setSelectedId(accounts[0]?.id ?? "");
    });
  };

  const shellCls = embedded
    ? "space-y-3"
    : "rounded-lg border border-border bg-surface p-4";

  return (
    <div className={shellCls}>
      {!embedded && (
        <h3 className="text-sm font-semibold">Google Ads — this store</h3>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        You can link several Google Ads accounts to the same store. Spend is summed in P&amp;L.
        {googleAccount
          ? " You already have at least one linked — add another below."
          : ""}
      </p>

      {oauthOk && (
        <p className="mt-3 rounded-lg border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">
          Gmail autorizado neste workspace.
        </p>
      )}
      {oauthErr && (
        <p className="mt-3 rounded-lg border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">
          {oauthErr === "state"
            ? "Google sign-in failed on return (OAuth session). Try “Authorize another Gmail” again and pick the account on Google’s screen."
            : `OAuth falhou: ${oauthErr}`}
        </p>
      )}

      {workspaceGoogleLogins.length === 0 ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            Authorize Gmail in this workspace — you can use the same Gmail in other
            workspaces; each one stores its own login.
          </p>
          <Link
            href={googleOAuthStart}
            className="inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90"
          >
            Autorizar Gmail (Google Ads)
          </Link>
          <p className="text-xs text-muted-foreground">
            Also in{" "}
            <Link
              href="/definicoes#google-ads"
              className="font-medium text-accent underline-offset-2 hover:underline"
            >
              Settings → Integrations
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {!googleAdsApiReady && (
            <p className="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
              The server does not have{" "}
              <strong className="font-medium text-foreground">
                GOOGLE_ADS_DEVELOPER_TOKEN
              </strong>{" "}
              (Vercel). You can save the account with the Customer ID below — sync
              only starts automatically once the token is configured. Spend
              manual funciona sempre.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Gmail (workspace)
              </label>
              <select
                value={credentialId}
                onChange={(e) => {
                  setCredentialId(e.target.value);
                  setDiscovered([]);
                  setSelectedId("");
                  setDiscoverError("");
                  setDiscoverHint("");
                  setManualMode(!googleAdsApiReady);
                }}
                className={inputCls}
              >
                {workspaceGoogleLogins.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loginEmail}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                MCC / conta gestora
              </label>
              <input
                value={mccId}
                onChange={(e) => setMccId(e.target.value)}
                inputMode="numeric"
                placeholder="307-150-8958"
                autoComplete="off"
                className={inputCls}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                BettencourtRosa LLC — needed to list every client,
                not only accounts where this Gmail is a direct user.
              </p>
            </div>
          </div>

          {googleAdsApiReady && (
            <button
              type="button"
              disabled={discovering || !credentialId}
              onClick={runDiscover}
              className="rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              {discovering ? "A procurar…" : "Procurar contas Google Ads"}
            </button>
          )}

          <Link
            href={googleOAuthStart}
            className="inline-flex text-xs font-medium text-accent underline-offset-2 hover:underline"
          >
            Autorizar outro Gmail neste workspace
          </Link>

          {discoverError && (
            <p className="text-sm text-negative">{discoverError}</p>
          )}
          {discoverHint && (
            <p className="rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
              {discoverHint}
            </p>
          )}

          {discovered.length > 0 && !manualMode && (
            <p className="text-xs text-muted-foreground">
              {discovered.length} conta{discovered.length === 1 ? "" : "s"} na
              API
              {mccId.trim()
                ? ` (MCC ${formatCid(mccId.trim())})`
                : ""}. Don’t see the account? Use{" "}
              <button
                type="button"
                onClick={() => setManualMode(true)}
                className="text-accent underline-offset-2 hover:underline"
              >
                Customer ID manual
              </button>
              . Confirm the selected Gmail is the one in the top-right
              do Google Ads.
            </p>
          )}

          {discovered.length > 0 && !manualMode && (
            <form action={action} className="space-y-3">
              <input type="hidden" name="storeId" value={storeId} />
              <input type="hidden" name="platform" value="google" />
              <input type="hidden" name="googleCredentialId" value={credentialId} />
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Conta Google Ads
                </label>
                <select
                  name="externalAccountId"
                  required
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Pick an account…</option>
                  {discovered.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatCid(a.id)}) · {a.currency}
                    </option>
                  ))}
                </select>
              </div>
              {selected && (
                <input type="hidden" name="accountName" value={selected.name} />
              )}
              <input
                type="hidden"
                name="googleLoginCustomerId"
                value={selected?.loginCustomerId || mccId.trim()}
              />
              {state.error && (
                <p className="text-sm text-negative">{state.error}</p>
              )}
              {state.ok && (
                <p className="text-sm text-positive">Conta Google ligada.</p>
              )}
              <button
                type="submit"
                disabled={pending || !selectedId}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:opacity-60"
              >
                {pending ? "A ligar…" : "Link this account to the store"}
              </button>
            </form>
          )}

          {manualMode && (
            <div className="space-y-2">
              {discovered.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManualMode(false)}
                  className="text-xs text-accent underline-offset-2 hover:underline"
                >
                  Back to the account list
                </button>
              )}
              <form action={action} className="space-y-3">
                <input type="hidden" name="storeId" value={storeId} />
                <input type="hidden" name="platform" value="google" />
                <input type="hidden" name="googleCredentialId" value={credentialId} />
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Customer ID (10 digits)
                  </label>
                  <input
                    name="externalAccountId"
                    required
                    inputMode="numeric"
                    placeholder="962-828-5107"
                    className={inputCls}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Number in the top-right of Google Ads (e.g.{" "}
                    962-828-5107).
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    MCC / gestor (opcional)
                  </label>
                  <input
                    key={mccId || "mcc-empty"}
                    name="googleLoginCustomerId"
                    inputMode="numeric"
                    placeholder="307-150-8958"
                    defaultValue={mccId}
                    className={inputCls}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    MCC Customer ID for BettencourtRosa (307-150-8958), not the
                    store’s. Without this the API cannot read clients only visible in the
                    MCC.
                  </p>
                </div>
                {state.error && (
                  <p className="text-sm text-negative">{state.error}</p>
                )}
                {state.ok && (
                  <p className="text-sm text-positive">Conta Google ligada.</p>
                )}
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
                >
                  {pending ? "A ligar…" : "Connect com ID manual"}
                </button>
              </form>
            </div>
          )}

          {googleAdsApiReady && !manualMode && (
            <button
              type="button"
              onClick={() => setManualMode(true)}
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              Ou introduzir Customer ID manualmente
            </button>
          )}
        </div>
      )}
    </div>
  );
}
