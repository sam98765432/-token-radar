# Token Radar — Live New-Token Launch Radar

![make.fun badge](https://make.fun/badge/token-radar-01.svg)
![rank badge](https://make.fun/badge/token-radar-01/sam98765432/-token-radar/rank.svg)
![reward badge](https://make.fun/badge/token-radar-01/sam98765432/-token-radar/reward.svg)

Built for the make.fun bounty: [Build the best token launch radar](https://make.fun/bounty/token-radar-01)

Try it live: https://sam98765432.github.io/-token-radar/ · Demo video: https://youtu.be/lX5CNCLNnZE

A static single-page web app that tracks **live new token launches** across
Solana (Pump.fun, Raydium), Ethereum (Uniswap) and Base — built for the
make.fun bounty **"Build the best token launch radar"**
($1,325 · deadline Mon 14 Dec 2026 17:00 WIB).

Every number on the page comes from a **live public API**. There is no mock,
hardcoded or demo token data anywhere in the code.

## What it does

- **Live feed** of newly launched tokens, auto-refreshed every 45 s
  (with a visible countdown, last-updated time, and a pause button).
- **Per-token signals:** price, liquidity, 24 h volume, market cap / FDV,
  24 h price change, buys vs sells (with a buy-pressure bar), age, chain +
  DEX, and holder count when the API provides it.
- **Opportunity / risk score 0–100 with visible reasons** — every card
  expands to show exactly why it scored that way
  (e.g. "High liquidity $21.6K (+7)", "Sell pressure — only 38% buys (−6)",
  "HONEYPOT detected — buys may never sell").
  Labels: **HOT ≥ 70**, **WATCH 45–69**, **RISKY < 45**, **SCAM RISK** on
  honeypot detection.
- **Filters & sort:** by chain, DEX, search (symbol / name / address),
  minimum liquidity / volume / score; sort by score, volume, liquidity,
  newest, or 24 h change.
- **Launch alerts:** set a minimum score, liquidity and volume (and chain);
  when a *newly seen* launch matches, it appears in the alert list, a toast
  shows, and a sound plays. Criteria persist in `localStorage`.
- **Graceful failure:** if an API is down or rate-limited, a clear error
  banner shows and the last good data stays on screen — data is never faked.
- **Design:** dark trading-dashboard theme, responsive (desktop + mobile),
  UI text in English.

## Data sources (all free, no API key)

| Source | Used for | Notes |
|---|---|---|
| **Dexscreener** `api.dexscreener.com` | `token-profiles/latest/v1` (newest tokens) + `token-pairs/v1/{chain}/{token}` (price, liquidity, volume, txns, FDV/market cap, pair age, socials) | 300 req/min. Primary source. |
| **GeckoTerminal** `api.geckoterminal.com` | `/networks/{solana,base,eth}/new_pools` (newest pools per chain) | 30 req/min. Retries once on HTTP 429 and spaces calls 700 ms apart. |
| **GoPlus** `api.gopluslabs.io` | `token_security/{1,8453,56}` (EVM chains only) — honeypot, mintable, buy/sell tax, ownership, holder count, top-holder % | Batched (up to 20 addresses/call), only for EVM tokens. **Solana is not supported by GoPlus** (their API returns an error), so Solana tokens are scored with on-chain heuristics from Dexscreener data and the card says so honestly. |

## How to run locally

```bash
cd token-radar
python3 -m http.server 8123
# open http://localhost:8123
```

No build step, no backend, no secrets. Any static host works
(GitHub Pages, Netlify, Vercel, Cloudflare Pages).

## How it was verified (4 Dec 2026)

Two automated tests in `/tmp/token-radar-test/` (not part of the deliverable):

- `test-live.mjs` — runs the app's real fetch + normalize + score pipeline
  against the live APIs. Result: **26–34 real tokens** across 3 chains and
  8–11 DEXs per run; filters, sort and alert matching all pass.
- `test-render.mjs` — loads the real `index.html` + `app.js` in jsdom with
  Node's `fetch` injected, waits for a real refresh cycle, and asserts the
  DOM renders live cards. Result: **58 live launches rendered**, status
  `● LIVE`, filters/sort/search and alert logic all pass.

Real tokens seen during verification (live data, 4 Dec 2026 ~06:30 UTC):

| Token | Chain / DEX | Score | Liquidity | 24 h volume | Mkt cap | 24 h chg | Buys / sells |
|---|---|---|---|---|---|---|---|
| ELON — The Orange Bull | Solana / PumpSwap | **90 HOT** | $21.6K | $225K | $103K | +264% | 4042 / 2377 |
| Emmy the QuantumDog | Solana | **85 HOT** | $96.4K | $1.60M | $1.80M | +1673% | — |
| SUZY | Solana / PumpSwap | **76 HOT** | $14.2K | $135K | $48.5K | +69% | 1342 / 1233 |

## Files

- `index.html` — page structure (header/status, stats, alerts panel, filters, token grid, footer)
- `styles.css` — dark dashboard theme, responsive
- `main.ts` — all logic (ES module; pure functions are exported so they can be unit-tested in Node: `scoreToken`, `normalizeDexscreenerPair`, `normalizeGeckoPool`, `applyFilters`, `sortTokens`, `alertMatches`, formatters). Compiled with esbuild to `main.js`, which `index.html` loads.
- `main.js` — compiled output of `main.ts` (generated, do not edit by hand)
- `LICENSE` — MIT
- `README.md` — this file

## Known gaps vs the bounty checklist

- **Holders on Solana:** Dexscreener does not expose holder counts and the
  free holder APIs for Solana (Solscan, Helius) need API keys, so Solana
  cards show "—" for holders. EVM tokens get real holder counts from GoPlus.
- **GoPlus Solana:** unsupported by GoPlus itself (API error) — Solana risk
  scoring uses Dexscreener heuristics and says so on the card.
- **GeckoTerminal rate limits:** free tier is 30 req/min; the app retries
  once on 429 and spaces calls, and each chain fails independently (a 429 on
  one chain never blocks the others).
- **Alerts are in-page only:** sound + toast + list. No push notifications
  or email (not possible from a static page without a backend).
- **Feed depth:** the grid renders the newest ~60 tokens after filtering;
  older launches are pruned after 48 h to keep the list fresh.

## Submission status (4 Dec 2026)

- **Live hosted URL** — https://sam98765432.github.io/-token-radar/ (GitHub Pages, verified live)
- **Public GitHub repo** — https://github.com/sam98765432/-token-radar
- **Demo video (1:18)** — https://youtu.be/lX5CNCLNnZE
- **Submit** at https://make.fun/bounty/token-radar-01 via
  "Submit an entry" with the repo link + transcript bundle.
