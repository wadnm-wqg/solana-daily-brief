# SolBrief — Solana's daily on-chain brief

**Live:** https://solbrief-ftqinp9pg78.qoder.zone

One page, rebuilt every morning: what's trading on Solana, what just launched, and which pools deserve a second look before you buy.

![SolBrief live edition](docs/live.png)

## Why

Most Solana "trending" lists rank by raw volume — and raw volume is trivially wash-traded. On a typical morning the #1 pool on Solana shows tens of millions in 24h volume against a few cents of liquidity. SolBrief puts volume, liquidity, buy/sell counts and age side by side, then flags the mismatches automatically, so the numbers argue with each other in public.

Examples of the flags:

| flag | rule |
| --- | --- |
| `thin liq` | pool reserve under $20k |
| `churn 40x+` | 24h volume at least 40× liquidity |
| `sell wall` | sells at least 2× buys (min 200 sells) |
| `new pool` | pool younger than 6 hours |
| `pump` / `dump` | +100% / −35% in 24h |

## What's on the page

- **Morning stats** — SOL price, 24h move, token-wide volume, flag count.
- **Today's brief** — four sentences generated from the numbers (including the wash-trade call-out when it applies).
- **Trending now** — trending pools with price, 24h change, volume, liquidity, buys/sells, flags.
- **Fresh radar** — pools created in the last day, liquidity ≥ $1k, sorted by liquidity.
- **Volume leaders** — top pools by 24h volume, flags included.
- **Risk watch** — every flagged token translated into one plain sentence.
- **Post it** — the whole brief as a 4-part X thread, one click to copy.

## Data

All numbers come from the [GeckoTerminal public API](https://www.geckoterminal.com/dex-api) (CoinGecko onchain data), fetched directly in the browser — no API key, no backend:

- `/networks/solana/trending_pools`
- `/networks/solana/new_pools`
- `/networks/solana/pools?sort=h24_volume_usd_desc`
- `/networks/solana/tokens/{wSOL}`

The page refreshes itself every 2 minutes and retries with backoff when the public API rate-limits.

## Daily archive

`scripts/snapshot.mjs` builds the same brief server-side and writes `web/data/snap/YYYY-MM-DD.json` plus `web/data/index.json`. `docs/daily-cron.yml` is a ready-to-use GitHub Actions job (copy it to `.github/workflows/` in a repository where your token has workflow scope) that runs the script at 01:05 UTC and commits the snapshot — or run the script from any cron runner. Past editions are browsable from the header dropdown.

```bash
node scripts/snapshot.mjs            # snapshot for today (UTC)
node scripts/snapshot.mjs --date 2026-12-12 --site https://solbrief-ftqinp9pg78.qoder.zone
```

If the API is unreachable (rate limit, offline), the live page falls back to the latest archived edition instead of showing an empty screen.

## Run locally

```bash
node dev/server.mjs     # http://localhost:4173
```

No build step, no dependencies. Plain ES modules + static files. Deploys as a static site.

## Structure

```
web/
  index.html      masthead + shell
  app.js          rendering, archive mode (?d=YYYY-MM-DD), copy-thread
  core.js         data shaping, flags, brief/thread generation (shared with the snapshot script)
  api.js          live fetchers with retry/backoff
  styles.css      paper-briefing styling
  data/           daily snapshots + index
scripts/snapshot.mjs
dev/server.mjs
```

## Notes

- Prices and volumes are USD as reported by GeckoTerminal; "liquidity" is the pool reserve, not the token's total market depth.
- SolBrief reads data. It is not financial advice. Thin liquidity hurts — double-check any token at [TokenCheck](https://tokencheck-ftqinp9pg78.qoder.zone).
