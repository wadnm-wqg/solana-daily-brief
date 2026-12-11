// Pure data shaping shared by the browser app and the daily snapshot script.

export const STABLES = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const num = (v) => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

export function fmtUsd(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
  if (a >= 1) return n.toFixed(1);
  if (a > 0) return n.toFixed(2);
  return "0";
}

export function fmtPrice(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (n >= 1) return "$" + n.toFixed(2);
  if (n >= 0.01) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toPrecision(4);
}

export function fmtPct(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  const s = n > 0 ? "+" : "";
  return s + n.toFixed(1) + "%";
}

export function fmtAge(hours) {
  if (hours == null || !Number.isFinite(hours)) return "–";
  if (hours < 1) return Math.max(1, Math.round(hours * 60)) + "m";
  if (hours < 48) return hours.toFixed(1) + "h";
  return Math.round(hours / 24) + "d";
}

function tokenIndex(json) {
  const map = new Map();
  for (const t of (json && json.included) || []) {
    if (t.type === "token" && t.id) map.set(t.id, t.attributes || {});
  }
  return map;
}

function ageHours(iso) {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (Date.now() - t) / 3_600_000);
}

export function flagsFor(row) {
  const f = [];
  if (row.liq != null && row.liq < 20_000) f.push({ k: "thin", t: "thin liq" });
  if (row.liq > 0 && row.vol24 != null && row.vol24 / row.liq >= 40) f.push({ k: "churn", t: "churn 40x+" });
  if (row.sells != null && row.buys != null && row.sells >= 2 * row.buys && row.sells >= 200) f.push({ k: "sell", t: "sell wall" });
  if (row.ageH != null && row.ageH < 6) f.push({ k: "new", t: "new pool" });
  if (row.chg24 != null && row.chg24 >= 100) f.push({ k: "pump", t: "pump" });
  if (row.chg24 != null && row.chg24 <= -35) f.push({ k: "dump", t: "dump" });
  return f;
}

function rowsFrom(poolsJson) {
  const toks = tokenIndex(poolsJson);
  const rows = [];
  for (const item of (poolsJson && poolsJson.data) || []) {
    const a = item.attributes || {};
    const rel = item.relationships || {};
    const baseId = rel.base_token && rel.base_token.data && rel.base_token.data.id;
    const ifName = a.name || "";
    const [leftName, rightName] = ifName.split(" / ");
    const bt = baseId ? toks.get(baseId) : null;
    const qt = rel.quote_token && rel.quote_token.data ? toks.get(rel.quote_token.data.id) : null;
    const mint = baseId ? baseId.replace(/^solana_/, "") : null;
    if (!mint) continue;
    const row = {
      pool: a.address,
      mint,
      symbol: (bt && bt.symbol) || leftName || mint.slice(0, 6),
      name: (bt && bt.name) || leftName || "",
      img: (bt && bt.image_url) || null,
      pair: rightName || (qt && qt.symbol) || "",
      dex: (rel.dex && rel.dex.data && rel.dex.data.id) || "",
      price: num(a.base_token_price_usd),
      chg24: num(a.price_change_percentage && a.price_change_percentage.h24),
      vol24: num(a.volume_usd && a.volume_usd.h24),
      liq: num(a.reserve_in_usd),
      buys: num(a.transactions && a.transactions.h24 && a.transactions.h24.buys),
      sells: num(a.transactions && a.transactions.h24 && a.transactions.h24.sells),
      ageH: ageHours(a.pool_created_at),
    };
    row.flags = flagsFor(row);
    rows.push(row);
  }
  return rows;
}

function dedupeByMint(rows) {
  const seen = new Map();
  for (const r of rows) {
    const prev = seen.get(r.mint);
    if (!prev || (r.vol24 || 0) > (prev.vol24 || 0)) seen.set(r.mint, r);
  }
  return [...seen.values()];
}

function by(prop) {
  return (a, b) => (b[prop] || 0) - (a[prop] || 0);
}

export function buildBrief(pack, opts = {}) {
  const siteUrl = opts.siteUrl || "";
  const now = new Date();
  const movers = dedupeByMint(rowsFrom(pack.trending).filter((r) => !STABLES.has(r.mint)))
    .sort(by("vol24")).slice(0, 12);
  const byVol = dedupeByMint(rowsFrom(pack.top).filter((r) => !STABLES.has(r.mint)))
    .sort(by("vol24")).slice(0, 10);
  const fresh = dedupeByMint(rowsFrom(pack.fresh).filter((r) => !STABLES.has(r.mint) && (r.liq || 0) >= 1000))
    .sort(by("liq")).slice(0, 10);

  const solTok = (pack.sol && pack.sol.data && pack.sol.data.attributes) || {};
  let solChg = null;
  for (const item of [...((pack.top && pack.top.data) || []), ...((pack.trending && pack.trending.data) || [])]) {
    const a = item.attributes || {};
    const rel = item.relationships || {};
    const base = rel.base_token && rel.base_token.data && rel.base_token.data.id;
    const quote = rel.quote_token && rel.quote_token.data && rel.quote_token.data.id;
    if (base === "solana_So11111111111111111111111111111111111111112" &&
        quote === "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v") {
      solChg = num(a.price_change_percentage && a.price_change_percentage.h24);
      break;
    }
  }
  const sol = {
    price: num(solTok.price_usd),
    chg24: solChg,
    vol24: num(solTok.volume_usd && solTok.volume_usd.h24),
  };

  const hotCount = movers.length;
  const thinCount = movers.filter((r) => (r.liq || 0) < 20_000).length;
  const flagCount = movers.reduce((s, r) => s + r.flags.length, 0) +
    fresh.reduce((s, r) => s + r.flags.length, 0);

  const dateLabel = now.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const date = now.toISOString().slice(0, 10);
  const topVol = byVol[0] || movers[0];
  const hottest = movers[0];
  const freshBig = fresh[0];
  const riskiest = [...movers].sort((a, b) => b.flags.length - a.flags.length)[0];

  const notes = [];
  if (topVol) {
    const wash = topVol.flags.some((f) => f.k === "churn") && (topVol.liq || 0) < 10_000;
    notes.push(wash
      ? `${topVol.symbol} tops volume ($${fmtUsd(topVol.vol24)} USD) on only $${fmtUsd(topVol.liq)} of liquidity — treat that volume as noise, not demand.`
      : `${topVol.symbol} leads volume: $${fmtUsd(topVol.vol24)} USD traded in the last 24h ($${fmtUsd(topVol.liq)} liquidity).`);
  }
  if (hottest && hottest !== topVol) notes.push(`Hottest trending token: ${hottest.symbol} at ${fmtPct(hottest.chg24)} 24h, ${fmtUsd(hottest.vol24)} volume.`);
  if (freshBig) notes.push(`${fresh.length} fresh pools on the radar — largest is ${freshBig.symbol} with $${fmtUsd(freshBig.liq)} liquidity, ${fmtAge(freshBig.ageH)} old.`);
  if (thinCount > 0) notes.push(`${thinCount} of ${hotCount} trending tokens sit under $20k liquidity. Read the flags before you buy.`);

  const thread = [];
  thread.push(`☀️ Solana morning brief — ${dateLabel}\nSOL ${fmtPrice(sol.price)} (${fmtPct(sol.chg24)} 24h) · ${fmtUsd(sol.vol24)} USD token volume`);
  if (hottest) thread.push(`🔥 Hottest: $${hottest.symbol} ${fmtPct(hottest.chg24)} 24h · ${fmtUsd(hottest.vol24)} traded · ${fmtUsd(hottest.liq)} liquidity${hottest.flags.length ? " · ⚠️ " + hottest.flags.map((f) => f.t).join(", ") : ""}`);
  if (freshBig) thread.push(`🆕 ${fresh.length} new pools live now. Biggest: $${freshBig.symbol} at ${fmtUsd(freshBig.liq)} liquidity (${fmtAge(freshBig.ageH)} old)`);
  thread.push(`⚠️ ${thinCount}/${hotCount} trending tokens under $20k liquidity.\nFull brief${siteUrl ? " → " + siteUrl : ""}`);

  return {
    date,
    generatedAt: now.toISOString(),
    siteUrl,
    sol,
    movers, fresh, byVol,
    stats: { hotCount, thinCount, freshCount: fresh.length, flagCount, riskiest: riskiest ? riskiest.symbol : null },
    notes,
    thread,
  };
}
