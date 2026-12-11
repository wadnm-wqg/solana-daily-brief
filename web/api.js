const BASE = "https://api.geckoterminal.com/api/v2";
const HEADERS = { accept: "application/json;version=20230302" };
const SOL_MINT = "So11111111111111111111111111111111111111112";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(BASE + path, { headers: HEADERS });
      if (res.ok) return await res.json();
      if (res.status === 429 && i < attempts - 1) {
        await sleep(2000 * (i + 1));
        continue;
      }
      throw new Error("upstream " + res.status);
    } catch (e) {
      lastErr = e;
      if (i < attempts - 1) await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

export async function fetchPack() {
  const [trending, fresh, top, sol] = await Promise.allSettled([
    get("/networks/solana/trending_pools?include=base_token"),
    get("/networks/solana/new_pools?include=base_token"),
    get("/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token"),
    get(`/networks/solana/tokens/${SOL_MINT}`),
  ]);
  if (trending.status === "rejected" && top.status === "rejected") {
    throw trending.reason || top.reason || new Error("network error");
  }
  const ok = (r) => (r.status === "fulfilled" ? r.value : {});
  return { trending: ok(trending), fresh: ok(fresh), top: ok(top), sol: ok(sol) };
}

export async function fetchArchiveIndex() {
  try {
    const res = await fetch("/data/index.json", { cache: "no-store" });
    if (!res.ok) return [];
    const j = await res.json();
    return Array.isArray(j.dates) ? j.dates : [];
  } catch {
    return [];
  }
}

export async function fetchSnapshot(date) {
  const res = await fetch(`/data/snap/${encodeURIComponent(date)}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error("snapshot not found");
  return res.json();
}
