import { fetchPack, fetchArchiveIndex, fetchSnapshot } from "./api.js";
import { buildBrief, fmtUsd, fmtPrice, fmtPct, fmtAge } from "./core.js";

const $ = (id) => document.getElementById(id);
const app = $("app");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function fmtCount(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return String(Math.round(n));
}

const cls = (n) => (n == null ? "" : n > 0 ? "up" : n < 0 ? "down" : "");

function flagsHTML(row) {
  return (row.flags || []).map((f) => `<span class="flag f-${esc(f.k)}">${esc(f.t)}</span>`).join("");
}

function tokenCell(row) {
  const img = row.img ? `<img src="${esc(row.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="noimg"></span>`;
  const href = `https://www.geckoterminal.com/solana/pools/${esc(row.pool)}`;
  return `<td class="tok"><a href="${href}" target="_blank" rel="noopener">${img}<span class="tokname"><b>${esc(row.symbol)}</b><small>${esc(row.pair)} · ${esc(row.dex)}</small></span></a></td>`;
}

function tableHTML(rows, cols) {
  const head = "<tr>" + cols.map((c) => `<th class="${c.num ? "num" : ""}">${c.label}</th>`).join("") + "</tr>";
  const body = rows.map((r, i) =>
    "<tr>" +
    `<td class="idx">${i + 1}</td>` +
    tokenCell(r) +
    cols.slice(1).map((c) => `<td class="${c.num ? "num " : ""}${c.hl ? cls(c.hl(r)) : ""}">${c.get(r)}</td>`).join("") +
    "</tr>"
  ).join("");
  return `<div class="tablewrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

const COLS_MARKET = [
  { label: "Token" },
  { label: "Price", num: true, get: (r) => esc(fmtPrice(r.price)) },
  { label: "24h", num: true, hl: (r) => r.chg24, get: (r) => esc(fmtPct(r.chg24)) },
  { label: "Vol 24h", num: true, get: (r) => "$" + esc(fmtUsd(r.vol24)) },
  { label: "Liquidity", num: true, get: (r) => "$" + esc(fmtUsd(r.liq)) },
  { label: "Buys/Sells", num: true, get: (r) => esc(fmtCount(r.buys)) + " / " + esc(fmtCount(r.sells)) },
  { label: "Flags", get: (r) => flagsHTML(r) },
];

const COLS_VOL = [
  { label: "Token" },
  { label: "Vol 24h", num: true, get: (r) => "$" + esc(fmtUsd(r.vol24)) },
  { label: "Liquidity", num: true, get: (r) => "$" + esc(fmtUsd(r.liq)) },
  { label: "24h", num: true, hl: (r) => r.chg24, get: (r) => esc(fmtPct(r.chg24)) },
  { label: "Flags", get: (r) => flagsHTML(r) },
];

const COLS_FRESH = [
  { label: "Token" },
  { label: "Age", num: true, get: (r) => esc(fmtAge(r.ageH)) },
  { label: "Liquidity", num: true, get: (r) => "$" + esc(fmtUsd(r.liq)) },
  { label: "Vol 24h", num: true, get: (r) => "$" + esc(fmtUsd(r.vol24)) },
  { label: "24h", num: true, hl: (r) => r.chg24, get: (r) => esc(fmtPct(r.chg24)) },
  { label: "Flags", get: (r) => flagsHTML(r) },
];

const FLAG_TEXT = {
  thin: "liquidity under $20k — a single sell can move price",
  churn: "volume over 40x liquidity in 24h — heavy in-and-out flow",
  sell: "sells at least 2x buys — exit pressure",
  new: "pool younger than 6 hours",
  pump: "up 100%+ in 24h — late buyers carry the risk",
  dump: "down 35%+ in 24h",
};

function riskRows(brief) {
  const seen = new Set();
  const out = [];
  for (const r of [...brief.movers, ...brief.fresh]) {
    if (!r.flags.length) continue;
    const key = r.mint + "|" + r.flags.map((f) => f.k).join(",");
    if (seen.has(key) || seen.has(r.mint)) continue;
    seen.add(r.mint);
    out.push(r);
    if (out.length >= 8) break;
  }
  return out;
}

function renderRisk(brief) {
  const rows = riskRows(brief);
  if (!rows.length) return `<p class="muted">Clean morning — no major flags on today's leaderboard.</p>`;
  return `<ol class="risklist">${rows.map((r) =>
    `<li><b>${esc(r.symbol)}</b> — ${r.flags.map((f) => esc(FLAG_TEXT[f.k] || f.t)).join("; ")}.</li>`
  ).join("")}</ol>`;
}

function render(brief, mode) {
  const gen = new Date(brief.generatedAt);
  const stamp = mode === "snap"
    ? "archived · data as of " + gen.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
    : "updated " + gen.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  $("stamp").textContent = stamp;
  $("dayline").textContent = gen.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  const s = brief.stats;
  app.innerHTML = `
  ${mode === "snap" ? `<p class="archive-banner">You're reading an archived brief. <a href="/">Back to the live edition →</a></p>` : ""}
  <section class="hero">
    <div class="stats">
      <div class="stat">
        <span class="label">SOL</span>
        <span class="big">${esc(fmtPrice(brief.sol.price))}</span>
        <span class="${cls(brief.sol.chg24)}">${esc(fmtPct(brief.sol.chg24))} 24h</span>
      </div>
      <div class="stat">
        <span class="label">SOL volume 24h</span>
        <span class="big">$${esc(fmtUsd(brief.sol.vol24))}</span>
        <span class="muted">token-wide</span>
      </div>
      <div class="stat">
        <span class="label">Risk flags</span>
        <span class="big">${s.flagCount}</span>
        <span class="muted">${s.thinCount}/${s.hotCount} hot tokens thin</span>
      </div>
      <div class="stat">
        <span class="label">Fresh pools</span>
        <span class="big">${s.freshCount}</span>
        <span class="muted">largest checked below</span>
      </div>
    </div>
    <div class="briefcard">
      <h2>Today's brief</h2>
      <ul>${brief.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    </div>
  </section>

  <section class="sheet">
    <header class="sheethead"><h2>Trending now</h2><span class="kicker">trending pools · sorted by 24h volume</span></header>
    ${tableHTML(brief.movers, COLS_MARKET)}
  </section>

  <section class="sheet">
    <header class="sheethead"><h2>Fresh radar</h2><span class="kicker">new pools · liquidity ≥ $1k · sorted by liquidity</span></header>
    ${tableHTML(brief.fresh, COLS_FRESH)}
  </section>

  <section class="sheet">
    <header class="sheethead"><h2>Volume leaders</h2><span class="kicker">top pools by 24h volume</span></header>
    ${tableHTML(brief.byVol, COLS_VOL)}
  </section>

  <section class="sheet risk">
    <header class="sheethead"><h2>Risk watch</h2><span class="kicker">auto-generated from today's numbers</span></header>
    ${renderRisk(brief)}
  </section>

  <section class="sheet thread">
    <header class="sheethead"><h2>Post it</h2><span class="kicker">today's brief, ready for X</span></header>
    <pre id="threadtext">${esc(brief.thread.join("\n\n"))}</pre>
    <button id="copy" class="btn primary" type="button">Copy thread</button>
  </section>
  `;

  const copy = $("copy");
  if (copy) {
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(brief.thread.join("\n\n"));
        copy.textContent = "Copied ✓";
        setTimeout(() => (copy.textContent = "Copy thread"), 1600);
      } catch {
        copy.textContent = "Select & copy manually";
      }
    });
  }
}

function renderError(err) {
  app.innerHTML = `
  <section class="loading">
    <p class="kicker">Couldn't load pool data</p>
    <p>${esc(err && err.message ? err.message : "network error")}. The public API may be rate-limiting — try Refresh in a minute.</p>
  </section>`;
}

let timer = null;
let currentDate = null;
let archiveDates = [];

async function loadLive() {
  clearTimeout(timer);
  currentDate = null;
  history.replaceState(null, "", "/");
  app.innerHTML = `<section class="loading"><p class="kicker">Pulling live pool data</p><p>Reading Solana pools from CoinGecko's onchain API…</p></section>`;
  try {
    const pack = await fetchPack();
    const brief = buildBrief(pack, { siteUrl: location.origin });
    render(brief, "live");
    timer = setTimeout(loadLive, 120_000);
  } catch (e) {
    if (archiveDates[0]) {
      try {
        const snap = await fetchSnapshot(archiveDates[0]);
        render(snap.brief, "snap");
        const b = document.querySelector(".archive-banner");
        if (b) b.innerHTML = `Live API is unavailable right now — showing the latest saved edition. <a href="/">Retry live →</a>`;
        syncArchive();
        return;
      } catch {}
    }
    renderError(e);
  }
  syncArchive();
}

async function loadSnap(date) {
  clearTimeout(timer);
  app.innerHTML = `<section class="loading"><p class="kicker">Loading archive</p><p>${esc(date)}</p></section>`;
  try {
    const snap = await fetchSnapshot(date);
    currentDate = date;
    render(snap.brief, "snap");
  } catch (e) {
    renderError(e);
  }
  syncArchive();
}

function syncArchive() {
  const sel = $("archive");
  if (!archiveDates.length) { sel.hidden = true; return; }
  sel.hidden = false;
  sel.innerHTML = `<option value="">Live edition</option>` +
    archiveDates.map((d) => `<option value="${esc(d)}"${d === currentDate ? " selected" : ""}>${esc(d)}</option>`).join("");
}

async function boot() {
  $("refresh").addEventListener("click", () => loadLive());
  $("archive").addEventListener("change", (e) => {
    const d = e.target.value;
    if (d) {
      history.replaceState(null, "", "/?d=" + encodeURIComponent(d));
      loadSnap(d);
    } else {
      loadLive();
    }
  });
  archiveDates = await fetchArchiveIndex();
  const d = new URLSearchParams(location.search).get("d");
  if (d) await loadSnap(d); else await loadLive();
}

boot();
