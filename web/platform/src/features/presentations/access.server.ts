import "server-only";

import { cookies } from "next/headers";
import { parseAccountProfile } from "@/lib/web-api/contracts";
import { webServerFetch } from "@/lib/web-api/server";
import { deckQuotePath, deckQuoteSchema, type DeckQuote } from "./deck-quote";

export type PresentationAccess =
  | { kind: "guest" | "refresh_required" | "unavailable" }
  | { kind: "authenticated"; accountId: string };

export async function presentationApiReachable() {
  try {
    const response = await webServerFetch(deckQuotePath, { signal: AbortSignal.timeout(1500), redirect: "error" });
    return response.ok || response.status === 401;
  } catch { return false; }
}

export async function loadPresentationQuote(): Promise<DeckQuote | null> {
  try {
    const response = await webServerFetch(deckQuotePath, { signal: AbortSignal.timeout(3000), redirect: "error" });
    return response.ok ? deckQuoteSchema.parse(await response.json()) : null;
  } catch {
    return null;
  }
}

export async function loadPresentationAccess(): Promise<PresentationAccess> {
  const request = await cookies();
  const refresh = request.has("nh_refresh");
  if (!request.has("nh_access") && !refresh) return { kind: "guest" };

  try {
    const result = await webServerFetch("/web/v1/me", { signal: AbortSignal.timeout(3_000), redirect: "error" });
    if (result.status === 401) return { kind: refresh ? "refresh_required" : "guest" };
    if (result.status !== 200) return { kind: "unavailable" };
    const profile = parseAccountProfile(await result.json());
    return { kind: "authenticated", accountId: profile.account_id };
  } catch {
    return { kind: "unavailable" };
  }
}
