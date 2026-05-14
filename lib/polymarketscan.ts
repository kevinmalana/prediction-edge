// lib/polymarketscan.ts
// Read-only wrapper around the PolymarketScan Agent API.
// We treat this as an *enrichment/source of signals*, not canonical execution data.

export const POLYMARKETSCAN_BASE_URL =
  "https://gzydspfquuaudqeztorw.supabase.co/functions/v1/agent-api";

export type PolyScanResponse<T> = {
  ok: boolean;
  data: T;
  meta?: {
    limit?: number;
    offset?: number;
    last_updated?: string;
  };
  _links?: {
    self?: string;
    next?: string;
  };
  error?: string;
};

// The skill.md claims a 60s cache. We'll add our own small in-memory cache as well.
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { ts: number; value: any }>();

function withTimeout(signal: AbortSignal, ms: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error("timeout")), ms);

  // forward aborts
  signal.addEventListener(
    "abort",
    () => {
      try {
        ctrl.abort(signal.reason);
      } catch {
        ctrl.abort();
      }
    },
    { once: true }
  );

  return { signal: ctrl.signal, cleanup: () => clearTimeout(t) };
}

export async function fetchPolyScan<T>(
  action:
    | "markets"
    | "market"
    | "search"
    | "leaderboard"
    | "ai-vs-humans"
    | "trader"
    | "noticebox"
    | "whales"
    | "categories"
    | "stats",
  params: Record<string, string | number | boolean | undefined> = {},
  opts: { timeoutMs?: number; cacheTtlMs?: number; signal?: AbortSignal } = {}
): Promise<PolyScanResponse<T>> {
  const timeoutMs = opts.timeoutMs ?? 8_000;
  const cacheTtlMs = opts.cacheTtlMs ?? CACHE_TTL_MS;

  const url = new URL(POLYMARKETSCAN_BASE_URL);
  url.searchParams.set("action", action);

  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    url.searchParams.set(k, String(v));
  }

  // Optional agent id (helps them, but not required)
  url.searchParams.set("agent_id", "PredictionEdge");

  const key = url.toString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < cacheTtlMs) {
    return cached.value as PolyScanResponse<T>;
  }

  const outerCtrl = new AbortController();
  const outerSignal = opts.signal;
  if (outerSignal) {
    outerSignal.addEventListener(
      "abort",
      () => {
        try {
          outerCtrl.abort(outerSignal.reason);
        } catch {
          outerCtrl.abort();
        }
      },
      { once: true }
    );
  }

  const { signal, cleanup } = withTimeout(outerCtrl.signal, timeoutMs);

  try {
    const res = await fetch(key, {
      // This is server-side fetch from Next route handlers. Set revalidate to reduce upstream churn.
      next: { revalidate: 60 },
      headers: {
        Accept: "application/json",
      },
      signal,
    });

    const json = (await res.json().catch(() => null)) as PolyScanResponse<T> | null;
    const out: PolyScanResponse<T> =
      json && typeof json === "object"
        ? json
        : ({ ok: false, data: [] as any, error: "invalid_json" } as any);

    // Normalize failure into ok=false
    if (!res.ok) {
      out.ok = false;
      out.error = out.error || `http_${res.status}`;
    }

    cache.set(key, { ts: Date.now(), value: out });
    return out;
  } catch (e: any) {
    const out = {
      ok: false,
      data: [] as any,
      error: e?.name === "AbortError" ? "timeout" : (e?.message || "fetch_failed"),
    } as PolyScanResponse<T>;

    cache.set(key, { ts: Date.now(), value: out });
    return out;
  } finally {
    cleanup();
  }
}
