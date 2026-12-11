import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildBrief } from "../web/core.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DATA = path.join(ROOT, "web", "data");
const SNAP = path.join(DATA, "snap");

const BASE = "https://api.geckoterminal.com/api/v2";
const SOL_MINT = "So11111111111111111111111111111111111111112";
const PATHS = {
  trending: "/networks/solana/trending_pools?include=base_token",
  fresh: "/networks/solana/new_pools?include=base_token",
  top: "/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=base_token",
  sol: `/networks/solana/tokens/${SOL_MINT}`,
};

const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy || "http://127.0.0.1:7897";

async function getJson(p) {
  const url = BASE + p;
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json;version=20230302" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return await res.json();
    throw new Error("http " + res.status);
  } catch (e) {
    const out = execFileSync("curl", [
      "-s", "--max-time", "40", "-x", PROXY,
      "-H", "accept:application/json;version=20230302", url,
    ], { maxBuffer: 32 * 1024 * 1024 }).toString();
    if (!out.trim()) throw new Error(`empty response for ${p} (direct: ${e.message})`);
    return JSON.parse(out);
  }
}

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const date = arg("date", new Date().toISOString().slice(0, 10));
const siteUrl = arg("site", process.env.BRIEF_SITE || "");

const [trending, fresh, top, sol] = await Promise.all([
  getJson(PATHS.trending),
  getJson(PATHS.fresh),
  getJson(PATHS.top),
  getJson(PATHS.sol),
]);

const brief = buildBrief({ trending, fresh, top, sol }, { siteUrl });

fs.mkdirSync(SNAP, { recursive: true });
const outFile = path.join(SNAP, date + ".json");
fs.writeFileSync(outFile, JSON.stringify({ date, brief }, null, 1));

const idxFile = path.join(DATA, "index.json");
let dates = [];
try { dates = JSON.parse(fs.readFileSync(idxFile, "utf8")).dates || []; } catch {}
dates = [...new Set([date, ...dates])].sort().reverse().slice(0, 60);
fs.writeFileSync(idxFile, JSON.stringify({ dates }, null, 1) + "\n");

console.log(`snapshot ${date}: ${brief.movers.length} trending / ${brief.fresh.length} fresh / ${brief.stats.flagCount} flags → ${outFile}`);
