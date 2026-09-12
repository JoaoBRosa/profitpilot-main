import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export type GoogleAdsOAuthStatePayload = {
  n: string;
  t: number;
  storeId?: string;
  returnTo: "anuncios" | "definicoes";
};

function hmacSecret(): string {
  return (
    process.env.GOOGLE_ADS_CLIENT_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    "profitpilot-oauth-state"
  );
}

function signBody(body: string): string {
  return createHmac("sha256", hmacSecret()).update(body).digest("base64url");
}

/** State OAuth auto-contido — não depende do cookie sobreviver ao round-trip Google. */
export function signGoogleAdsOAuthState(input: {
  returnTo: "anuncios" | "definicoes";
  storeId?: string | null;
}): string {
  const payload: GoogleAdsOAuthStatePayload = {
    n: randomBytes(8).toString("hex"),
    t: Date.now(),
    returnTo: input.returnTo,
    ...(input.storeId ? { storeId: input.storeId } : {}),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signBody(body)}`;
}

export function readGoogleAdsOAuthState(
  state: string | null | undefined,
  maxAgeMs = 20 * 60 * 1000,
): GoogleAdsOAuthStatePayload | null {
  if (!state || !state.includes(".")) return null;
  const dot = state.lastIndexOf(".");
  const body = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  if (!body || !sig) return null;

  const expected = signBody(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as GoogleAdsOAuthStatePayload;
    if (parsed.returnTo !== "anuncios" && parsed.returnTo !== "definicoes") {
      return null;
    }
    if (!parsed.t || Date.now() - parsed.t > maxAgeMs || Date.now() < parsed.t - 60_000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
