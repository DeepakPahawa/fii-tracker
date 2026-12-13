# EMA 9/26 + RSI strategy — build spec for `backtest-lab`

Everything needed to rebuild the EMA 9/26 cross + RSI strategy, its filters, exit rules and pool simulation in the
`backtest-lab` repo, with the data files and every result produced so far in `fii-tracker`.

- Source repo: `fii-tracker` (branch `feat/pool-simulation-tab`), UI under `web/src/etf/strategy/`.
- Generated: 2026-12-06. Data runs to **2026-11-06**.
- All rupee figures assume a **₹10,00,000 starting pool**. "L" = lakh (₹1,00,000).

> **Read §10 (known issues) before trusting any number here.** The price data has missing days that shift the EMAs, and the
> default ETF exclusions were chosen with hindsight.

---

## 1. What the strategy is

A daily, long-only, end-of-day swing strategy on a shortlist of ★ starred NSE ETFs.

1. **Signal** — on a daily bar, EMA 9 crosses *above* EMA 26 and RSI(14) is above 50.
2. **Entry** — buy at that day's close.
3. **Exit** — one of six interchangeable exit rules (§5), mostly "sell when the daily high reaches +2 / 3 / 4 / 5 %".
4. **Position sizing** — a shared pool of cash; all free cash is split equally across the day's signals (§6).
5. **Optional entry filters** — market regime, ETF trend, ADX, volume (§4). All four *reduced* returns in the tests (§8.3).

### Other strategy screens in the app (not part of the pool simulation)

| File | What it does |
|---|---|
| `web/src/etf/strategy/FlipStrategy.tsx`, `StarredFlip.tsx` | Lists every EMA 9/26 + RSI signal for one ETF / all ★ ETFs and how many trading days price took to reach +2/3/4/5 % above the signal close (`runStRsiFlip`). |
| `web/src/etf/strategy/momentum.ts`, `QuarterScan.tsx`, `StrategyPage.tsx` | A separate **rolling 3-month-quarter momentum** study (profit/loss of every 3 consecutive calendar months, with time to reach a target). Not an EMA strategy; listed for completeness. |
| `web/src/etf/strategy/PoolSim.tsx` | The pool simulation UI (the subject of this document). |

---

## 2. Files to port

| Purpose | Path in `fii-tracker` | Notes |
|---|---|---|
| Signal + EMA | `web/src/etf/strategy/stRsiFlip.ts` | `ema()` (SMA-seeded), `runStRsiFlip()`, constants `EMA_FAST=9`, `EMA_SLOW=26`, `RSI_MIN=50`. |
| RSI | `web/src/etf/strategy/momentum.ts` → `rsiSeries()` | Wilder RSI, `RSI_PERIOD = 14`. Only this function is needed. |
| Engine | `web/src/etf/strategy/poolEngine.ts` | `collectSignals`, `applyFilters`, `simulate`, `rulesFor`, `DEFAULT_EXCLUDED`, filter constants. |
| CSV parsing + `HRow` type | `web/src/etf/analysis/history.ts` → `parseCsv()` | Column mapping in §3. |
| Starred list | `web/src/etf/strategy/etfList.ts` → `STARRED` | 29 symbols (§3.2). |
| UI / exports | `web/src/etf/strategy/PoolSim.tsx` | Reference for defaults (capital ₹10 L, target 2 %, `DEFAULT_EXCLUDED`) and the CSV ledger export. |

The engine is pure TypeScript with no browser dependency except `import.meta.env.BASE_URL` inside `loadHistory()`
(not needed — load CSVs from disk and call `parseCsv`).

---

## 3. Data

### 3.1 Daily price files

`web/public/data/etf-history/daily/<SYMBOL>.csv` (also `weekly/<SYMBOL>.csv` and `manifest.json`).
Built by `node web/etf-proxy/fetch-history.mjs [SYMBOL]` from **Yahoo Finance daily bars joined with AMFI end-of-day NAV**
(via mfapi.in) by date. Splits are detected in price and NAV separately and both are put on the latest share basis.

Columns: `symbol,date,open,high,low,close,volume,nav,nav_raw,premium_pct,price_ret_pct,nav_ret_pct,gap_days`

The engine only reads `date, high, low, close, volume`. NAV/premium are used by the app's price-vs-NAV views, not by the strategy.

### 3.2 Universe and history length

29 ETFs are ★ starred; **27 have a daily file**. `SETFGOLD` and `AXISBNKETF` have no file, so they are silently dropped.
Signals of every loaded ETF (before exclusions): CONSUMBEES 57, GOLDBEES 49, INFRABEES 48, BANKBEES 47, JUNIORBEES 44, CPSEETF 42, PSUBNKBEES 42, NV20BEES 40, NIFTYBEES 38, DIVOPPBEES 31, HEALTHY 26, PHARMABEES 25, SILVERBEES 25, ITBEES 22, MOLOWVOL 22, MAFANG 20, AUTOBEES 20, HDFCBSE500 19, NIFTYQLITY 17, SENSEXIETF 15, QUAL30IETF 13, MONIFTY500 13, COMMOIETF 12, MAKEINDIA 11, MOMOMENTUM 10, ALPHAETF 9.

| ETF | First bar | Last bar | Rows |
|---|---|---|---:|
| ALPHAETF | 2025-03-03 | 2026-11-27 | 423 |
| AUTOBEES | 2022-01-24 | 2026-11-27 | 1190 |
| BANKBEES | 2016-11-07 | 2026-11-27 | 2475 |
| COMMOIETF | 2023-12-12 | 2026-11-27 | 723 |
| CONSUMBEES | 2014-04-22 | 2026-11-27 | 2947 |
| CPSEETF | 2016-11-07 | 2026-11-27 | 2475 |
| DIVOPPBEES | 2018-05-11 | 2026-11-27 | 1843 |
| GOLDBEES | 2016-11-07 | 2026-11-27 | 2475 |
| HDFCBSE500 | 2023-02-21 | 2026-11-27 | 921 |
| HEALTHY | 2021-10-26 | 2026-11-27 | 1251 |
| INFRABEES | 2016-11-07 | 2026-11-27 | 2475 |
| ITBEES | 2020-06-30 | 2026-11-27 | 1581 |
| JUNIORBEES | 2016-11-07 | 2026-11-27 | 2475 |
| MAFANG | 2021-05-14 | 2026-11-27 | 1313 |
| MAKEINDIA | 2023-08-29 | 2026-11-27 | 793 |
| MID150BEES | 2026-11-02 | 2026-11-27 | 18 |
| MOLOWVOL | 2022-03-30 | 2026-11-27 | 1144 |
| MOMOMENTUM | 2025-03-03 | 2026-11-27 | 423 |
| MONIFTY500 | 2023-10-06 | 2026-11-27 | 770 |
| NIFTYBEES | 2016-11-07 | 2026-11-27 | 2475 |
| NIFTYQLITY | 2022-08-19 | 2026-11-27 | 1046 |
| NV20BEES | 2015-06-19 | 2026-11-27 | 2814 |
| PHARMABEES | 2021-07-07 | 2026-11-27 | 1308 |
| PSUBNKBEES | 2016-11-07 | 2026-11-27 | 2475 |
| QUAL30IETF | 2023-08-10 | 2026-11-27 | 805 |
| SENSEXIETF | 2023-12-12 | 2026-11-27 | 723 |
| SILVERBEES | 2022-02-04 | 2026-11-27 | 1182 |

`MID150BEES` has only 18 rows (starts 2026-11-02), which looks like an incomplete fetch; it is excluded by default anyway.

### 3.3 Default exclusions

`DEFAULT_EXCLUDED` = `ALPHAETF, AUTOBEES, BANKBEES, FMCGIETF, GOLDBEES, ITBEES, MAKEINDIA, MID150BEES, MOMOMENTUM, NV20BEES, PSUBNKBEES, SBIGOLD, SENSEXIETF, SILVERBEES`
(9 ETFs, leaving 18 traded). They were dropped after a first backtest because of deep drawdowns / weak results —
**a hindsight choice**. The benchmark `NIFTYBEES` stays loaded for the market-regime filter even if excluded from trading.

---

## 4. Signal and entry filters (exact definitions)

| Item | Definition |
|---|---|
| EMA(n) | Seeded with the SMA of the first n closes, then `e = close·k + e·(1−k)`, `k = 2/(n+1)` (TradingView `ta.ema`). Undefined before bar n. |
| RSI(14) | Wilder: first average = simple mean of the first 14 gains / losses, then `avg = (avg·13 + x)/14`. `100` if no losses (`50` if no change either). |
| **Signal on day i** | `EMA9[i−1] ≤ EMA26[i−1]` **and** `EMA9[i] > EMA26[i]` **and** `RSI[i] > 50`. Bar i−1 is the previous row in the file (so missing rows matter, §10). |
| Entry price | `close[i]` |
| Filter: **Market regime** | `NIFTYBEES` close on the last bar ≤ signal date is above its 200-day SMA. |
| Filter: **ETF trend** | The ETF's own close is above its own 200-day SMA. |
| Filter: **ADX** | Wilder ADX(14) of the ETF is above 20 (first value after 27 bars). |
| Filter: **Volume** | Signal-day volume ≥ 1.5 × the mean volume of the previous 20 days (needs ≥ 75 % of those days to have volume > 0). |

A filter with insufficient history counts as *failed* when switched on.

---

## 5. Exit rules (`rulesFor(target)`)

Scanning starts the day **after** entry. `goal = close·(1+target%)`, `floor = close·0.98`.

| Id | Rule | Exit price |
|---|---|---|
| `hold` | Sell the first day `high ≥ goal`. If never, stays open at cost. | `goal` |
| `holdExcl` | Same, but signals that never reach the goal are dropped as if never taken. **Needs hindsight — cannot be traded.** | `goal` |
| `time15` | Sell at the target, else at the close of trading day 15. | `goal` or day-15 close |
| `sl2` | Sell at the target or at −2 %, whichever the day's high/low reaches first; if both on one day the **stop counts first**. | `goal` or `floor` |
| `ema` | Sell at the close of the first day `EMA9 < EMA26` (no target). | that close |
| `targetEma` | Sell at the target, or at the first `EMA9 < EMA26` close, whichever is first. | `goal` or that close |

Assumptions: a target fills at exactly `goal` whenever the daily high touched it (no queue / liquidity limit); a stop fills at exactly `floor`
even on a gap down (optimistic); no brokerage, STT, taxes, impact or slippage.

---

## 6. Pool and sizing

**Current engine (commit `ca27a1e` onwards):**

1. Group the signals of one date. Before buying, settle every open trade whose exit date ≤ that date (proceeds return to cash the same day).
2. `poolBefore = cash + Σ invested of open trades (at cost)`.
3. Each signal gets `cash × min(1/n, 0.5)` where n = signals that day (a lone signal takes at most 50 % of free cash), rounded to 2 dp.
4. If free cash < ₹1 the signal is **skipped** (recorded, not traded). Fractional units allowed.
5. Capital ₹10,00,000. Closed profits compound back into the pool; open trades count at cost.

**Legacy sizing (before `ca27a1e`)** — a fixed **5 % of the current pool per signal**, skipped when the slice exceeded free cash.
The six ledger CSVs in §9 were exported under this older rule (§8.4).

### Metrics

- **Final pool** = capital + Σ P&L of *closed* trades (open trades are not marked up).
- **CAGR** = `(final/capital)^(1/years) − 1`, years from the first buy to the last data day.
- **Max drawdown** = worst peak-to-trough of the pool valued daily, with open trades marked at each day's close.
- **Year table** counts a trade's profit in the year it *exited*.

---

## 7. How to reproduce

```ts
// Node/ts sketch — mirrors what PoolSim.tsx does
const data = STARRED.filter(hasCsv).map(symbol => ({ symbol, rows: parseCsv(readFileSync(`.../daily/${symbol}.csv`, 'utf8')) }));
const traded = data.filter(d => !DEFAULT_EXCLUDED.includes(d.symbol));
const sigs   = collectSignals(traded, data);                // `data` supplies the NIFTYBEES benchmark
const kept   = applyFilters(sigs, NO_FILTERS);               // or any Filters combination
const res    = simulate(kept, 'hold', 1_000_000, 2);        // rule id, capital, target %
```

Parity targets for the port (default exclusions, no filters, ₹10 L): **503 signals**; `hold` +2 % → **429 trades, 2 open, final ₹69.3 L, CAGR 16.98 %, max drawdown −24.1 %**.
With no exclusions: **717 signals**; `hold` +2 % → 649 trades, final ₹62.99 L (6,298,685), CAGR 16.08 %.

---

## 8. Results

All runs: ₹10 L start, EMA 9/26 + RSI > 50, entry at the signal close, current sizing (§6), data to 2026-11-06.
"Other exits" = stop / day-15 / EMA exits. "Open" trades have not hit any exit and are carried at cost.

### 8.1 Default exclusions (18 ETFs, 503 signals) — the main table


**Target +2%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 429 | 74 | 2 | 427 | 0 | ₹69.3 L | 593% | 17.0% | 12.9 | 344 | -24.1% |
| Target, hold until hit — skip never-hit (hindsight) | 427 | 73 | 0 | 427 | 0 | ₹71.8 L | 618% | 17.3% | 12.9 | 344 | -24.1% |
| Target or sell at day 15 | 450 | 53 | 0 | 382 | 68 | ₹53.0 L | 430% | 14.5% | 5.8 | 15 | -14.1% |
| Target or −2% stop | 452 | 51 | 0 | 258 | 194 | ₹13.6 L | 36% | 2.5% | 3.6 | 19 | -18.1% |
| Sell when EMA9 < EMA26 (no target) | 280 | 223 | 5 | 0 | 275 | ₹22.8 L | 128% | 6.9% | 32.5 | 235 | -41.7% |
| Target or EMA9 < EMA26 | 444 | 59 | 0 | 349 | 95 | ₹36.2 L | 262% | 11.0% | 4.5 | 31 | -16.5% |

**Target +3%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 382 | 121 | 5 | 377 | 0 | ₹97.0 L | 870% | 20.2% | 18 | 344 | -19.8% |
| Target, hold until hit — skip never-hit (hindsight) | 386 | 110 | 0 | 386 | 0 | ₹102.4 L | 924% | 20.7% | 18.8 | 344 | -19.8% |
| Target or sell at day 15 | 424 | 79 | 0 | 303 | 121 | ₹64.5 L | 545% | 16.3% | 8.1 | 15 | -12.7% |
| Target or −2% stop | 427 | 76 | 0 | 206 | 221 | ₹17.0 L | 70% | 4.4% | 4.6 | 26 | -15.1% |
| Sell when EMA9 < EMA26 (no target) | 280 | 223 | 5 | 0 | 275 | ₹22.8 L | 128% | 6.9% | 32.5 | 235 | -41.7% |
| Target or EMA9 < EMA26 | 414 | 89 | 0 | 291 | 123 | ₹47.8 L | 378% | 13.5% | 6.2 | 33 | -19.7% |

**Target +4%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 350 | 153 | 13 | 337 | 0 | ₹118.6 L | 1,086% | 22.2% | 24.2 | 353 | -22.3% |
| Target, hold until hit — skip never-hit (hindsight) | 345 | 140 | 0 | 345 | 0 | ₹124.5 L | 1,145% | 22.7% | 25.6 | 353 | -22.3% |
| Target or sell at day 15 | 375 | 128 | 4 | 221 | 150 | ₹58.0 L | 480% | 15.3% | 9.9 | 15 | -15.3% |
| Target or −2% stop | 390 | 113 | 2 | 156 | 232 | ₹15.5 L | 55% | 3.6% | 6 | 42 | -17.8% |
| Sell when EMA9 < EMA26 (no target) | 280 | 223 | 5 | 0 | 275 | ₹22.8 L | 128% | 6.9% | 32.5 | 235 | -41.7% |
| Target or EMA9 < EMA26 | 369 | 134 | 4 | 231 | 134 | ₹49.3 L | 393% | 13.8% | 8.2 | 41 | -18.9% |

**Target +5%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 350 | 153 | 17 | 333 | 0 | ₹138.8 L | 1,288% | 23.8% | 33.1 | 408 | -18% |
| Target, hold until hit — skip never-hit (hindsight) | 340 | 139 | 0 | 340 | 0 | ₹146.0 L | 1,360% | 24.3% | 34.2 | 408 | -18% |
| Target or sell at day 15 | 360 | 143 | 0 | 182 | 178 | ₹60.7 L | 507% | 15.7% | 11.1 | 15 | -19.6% |
| Target or −2% stop | 382 | 121 | 0 | 139 | 243 | ₹17.1 L | 71% | 4.4% | 7.3 | 55 | -15.6% |
| Sell when EMA9 < EMA26 (no target) | 280 | 223 | 5 | 0 | 275 | ₹22.8 L | 128% | 6.9% | 32.5 | 235 | -41.7% |
| Target or EMA9 < EMA26 | 364 | 139 | 0 | 209 | 155 | ₹56.5 L | 465% | 15.1% | 10 | 51 | -18.1% |

Notes:
- The EMA-only exit ignores the target, so its row is identical for every target.
- `hold` and `holdExcl` look best but `hold` leaves trades open for up to ~1 year (max days column) and `holdExcl` is not tradable.
- `sl2` (−2 % stop) and `ema` (EMA exit) are the worst: a −2 % stop is hit constantly on these ETFs, and the EMA exit gives back the move.

### 8.2 No exclusions (all 27 ETFs, 717 signals)


**Target +2%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 649 | 68 | 3 | 646 | 0 | ₹63.0 L | 530% | 16.1% | 15.7 | 732 | -30.6% |
| Target, hold until hit — skip never-hit (hindsight) | 646 | 66 | 0 | 646 | 0 | ₹67.8 L | 578% | 16.8% | 15.7 | 732 | -30.6% |
| Target or sell at day 15 | 649 | 68 | 0 | 542 | 107 | ₹59.2 L | 492% | 15.5% | 6 | 15 | -16.5% |
| Target or −2% stop | 667 | 50 | 0 | 391 | 276 | ₹16.4 L | 64% | 4.1% | 3.7 | 21 | -16.1% |
| Sell when EMA9 < EMA26 (no target) | 404 | 313 | 7 | 0 | 397 | ₹15.9 L | 59% | 3.8% | 32.9 | 235 | -50.2% |
| Target or EMA9 < EMA26 | 657 | 60 | 0 | 507 | 150 | ₹42.6 L | 326% | 12.5% | 4.5 | 34 | -22.4% |

**Target +3%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 525 | 192 | 11 | 514 | 0 | ₹62.7 L | 527% | 16.0% | 23.3 | 780 | -32.1% |
| Target, hold until hit — skip never-hit (hindsight) | 531 | 169 | 0 | 531 | 0 | ₹72.6 L | 626% | 17.4% | 23.9 | 780 | -32.1% |
| Target or sell at day 15 | 588 | 129 | 0 | 411 | 177 | ₹55.8 L | 458% | 14.9% | 8.3 | 15 | -21.4% |
| Target or −2% stop | 597 | 120 | 0 | 291 | 306 | ₹19.4 L | 94% | 5.5% | 4.9 | 27 | -11.7% |
| Sell when EMA9 < EMA26 (no target) | 404 | 313 | 7 | 0 | 397 | ₹15.9 L | 59% | 3.8% | 32.9 | 235 | -50.2% |
| Target or EMA9 < EMA26 | 586 | 131 | 0 | 402 | 184 | ₹50.4 L | 404% | 14.0% | 6.2 | 34 | -26.3% |

**Target +4%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 494 | 223 | 17 | 477 | 0 | ₹78.7 L | 687% | 18.2% | 33.7 | 781 | -37.4% |
| Target, hold until hit — skip never-hit (hindsight) | 490 | 196 | 0 | 490 | 0 | ₹85.7 L | 757% | 19.0% | 34.6 | 781 | -37.4% |
| Target or sell at day 15 | 520 | 197 | 6 | 297 | 217 | ₹46.6 L | 366% | 13.3% | 10 | 15 | -30.3% |
| Target or −2% stop | 564 | 153 | 4 | 225 | 335 | ₹18.8 L | 88% | 5.2% | 6.5 | 59 | -14.2% |
| Sell when EMA9 < EMA26 (no target) | 404 | 313 | 7 | 0 | 397 | ₹15.9 L | 59% | 3.8% | 32.9 | 235 | -50.2% |
| Target or EMA9 < EMA26 | 536 | 181 | 6 | 329 | 201 | ₹53.8 L | 438% | 14.6% | 8.6 | 51 | -33.1% |

**Target +5%**

| Exit rule | Trades taken | Skipped (no cash) | Still open | Target exits | Other exits | Final pool | Total return | CAGR | Avg days held | Max days held | Max drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 501 | 216 | 20 | 481 | 0 | ₹86.5 L | 765% | 19.1% | 41.9 | 806 | -36.9% |
| Target, hold until hit — skip never-hit (hindsight) | 501 | 177 | 0 | 501 | 0 | ₹95.4 L | 854% | 20.1% | 42.7 | 806 | -36.9% |
| Target or sell at day 15 | 526 | 191 | 7 | 257 | 262 | ₹51.2 L | 412% | 14.2% | 11.2 | 15 | -30.2% |
| Target or −2% stop | 569 | 148 | 5 | 211 | 353 | ₹20.4 L | 104% | 6.0% | 7.5 | 62 | -14% |
| Sell when EMA9 < EMA26 (no target) | 404 | 313 | 7 | 0 | 397 | ₹15.9 L | 59% | 3.8% | 32.9 | 235 | -50.2% |
| Target or EMA9 < EMA26 | 549 | 168 | 7 | 314 | 228 | ₹66.2 L | 562% | 16.6% | 10.1 | 51 | -32.4% |

### 8.3 Entry filters (all 16 combinations), `hold` rule, default exclusions

Filters need the benchmark's 200-day average, which exists only from **2017-08-24**, so every row below is run from that date
(the baseline therefore differs from §8.1). **No filter beat the unfiltered strategy** — each one cut trades and CAGR.

**Target +2 %**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 401 | 399 | 2 | ₹56.1 L | 20.5% | -24.1% | 13.3 |
| Market regime | 346 | 310 | 309 | 1 | ₹43.9 L | 17.3% | -24.1% | 13.6 |
| ETF trend | 295 | 258 | 257 | 1 | ₹34.5 L | 14.3% | -16.9% | 14.8 |
| ADX | 248 | 233 | 231 | 2 | ₹39.3 L | 15.9% | -11.3% | 9.8 |
| Volume | 99 | 99 | 98 | 1 | ₹19.5 L | 7.6% | -10.4% | 10.7 |
| Market regime + ETF trend | 264 | 229 | 228 | 1 | ₹32.2 L | 13.5% | -16.9% | 14.3 |
| Market regime + ADX | 189 | 179 | 177 | 2 | ₹31.0 L | 13.0% | -9.2% | 9.5 |
| ETF trend + ADX | 153 | 150 | 148 | 2 | ₹25.3 L | 10.5% | -10.6% | 10.1 |
| Market regime + Volume | 69 | 69 | 69 | 0 | ₹17.2 L | 6.1% | -9.1% | 10.6 |
| ETF trend + Volume | 64 | 64 | 63 | 1 | ₹16.0 L | 5.3% | -10.4% | 12.9 |
| ADX + Volume | 52 | 52 | 52 | 0 | ₹15.7 L | 5.1% | -7.9% | 9.3 |
| Market regime + ETF trend + ADX | 141 | 138 | 136 | 2 | ₹23.8 L | 9.8% | -9.2% | 10 |
| Market regime + ETF trend + Volume | 51 | 51 | 51 | 0 | ₹15.3 L | 4.8% | -9.1% | 11.8 |
| Market regime + ADX + Volume | 41 | 41 | 41 | 0 | ₹14.4 L | 4.1% | -5.2% | 9.5 |
| ETF trend + ADX + Volume | 33 | 33 | 33 | 0 | ₹13.6 L | 3.4% | -7.9% | 11.5 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 29 | 0 | ₹13.1 L | 3.0% | -5.2% | 10.5 |

**Target +3 %**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 355 | 350 | 5 | ₹71.9 L | 23.8% | -19.8% | 18.7 |
| Market regime | 346 | 261 | 257 | 4 | ₹55.6 L | 20.4% | -19.8% | 20.3 |
| ETF trend | 295 | 242 | 238 | 4 | ₹41.6 L | 16.6% | -16.9% | 20.5 |
| ADX | 248 | 211 | 207 | 4 | ₹47.2 L | 18.3% | -10.9% | 18.6 |
| Volume | 99 | 96 | 94 | 2 | ₹22.4 L | 9.2% | -10.4% | 16.2 |
| Market regime + ETF trend | 264 | 213 | 210 | 3 | ₹38.4 L | 15.6% | -16.9% | 20.2 |
| Market regime + ADX | 189 | 157 | 153 | 4 | ₹36.6 L | 15.0% | -10.9% | 20.2 |
| ETF trend + ADX | 153 | 136 | 132 | 4 | ₹29.1 L | 12.2% | -10.9% | 20.5 |
| Market regime + Volume | 69 | 66 | 65 | 1 | ₹19.1 L | 7.4% | -9.1% | 17 |
| ETF trend + Volume | 64 | 63 | 61 | 2 | ₹17.7 L | 6.5% | -10.4% | 20.2 |
| ADX + Volume | 52 | 51 | 51 | 0 | ₹17.8 L | 6.5% | -7.9% | 16.5 |
| Market regime + ETF trend + ADX | 141 | 125 | 122 | 3 | ₹27.4 L | 11.5% | -10.9% | 20.6 |
| Market regime + ETF trend + Volume | 51 | 50 | 49 | 1 | ₹16.9 L | 5.9% | -9.1% | 19.6 |
| Market regime + ADX + Volume | 41 | 40 | 40 | 0 | ₹16.1 L | 5.3% | -5.2% | 17 |
| ETF trend + ADX + Volume | 33 | 33 | 33 | 0 | ₹15.2 L | 4.7% | -7.9% | 21.6 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 29 | 0 | ₹14.6 L | 4.2% | -5.2% | 20.2 |

**Target +4 %**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 322 | 309 | 13 | ₹81.9 L | 25.5% | -22.3% | 25.3 |
| Market regime | 346 | 240 | 233 | 7 | ₹63.1 L | 22.0% | -22.3% | 27.8 |
| ETF trend | 295 | 227 | 216 | 11 | ₹48.9 L | 18.7% | -20.4% | 27.1 |
| ADX | 248 | 210 | 202 | 8 | ₹54.7 L | 20.1% | -14.9% | 27.1 |
| Volume | 99 | 95 | 91 | 4 | ₹26.8 L | 11.4% | -12.6% | 23.8 |
| Market regime + ETF trend | 264 | 198 | 191 | 7 | ₹44.7 L | 17.5% | -20.4% | 28.1 |
| Market regime + ADX | 189 | 167 | 161 | 6 | ₹45.6 L | 17.8% | -14.9% | 28.6 |
| ETF trend + ADX | 153 | 146 | 139 | 7 | ₹33.8 L | 14.0% | -14.6% | 29.6 |
| Market regime + Volume | 69 | 66 | 64 | 2 | ₹23.1 L | 9.6% | -12.6% | 26.3 |
| ETF trend + Volume | 64 | 63 | 60 | 3 | ₹20.5 L | 8.2% | -12.6% | 29.3 |
| ADX + Volume | 52 | 51 | 50 | 1 | ₹20.5 L | 8.2% | -12.3% | 23 |
| Market regime + ETF trend + ADX | 141 | 134 | 128 | 6 | ₹32.4 L | 13.5% | -14.5% | 30 |
| Market regime + ETF trend + Volume | 51 | 50 | 49 | 1 | ₹19.9 L | 7.8% | -12.6% | 30.4 |
| Market regime + ADX + Volume | 41 | 40 | 39 | 1 | ₹18.3 L | 6.9% | -12.3% | 24.2 |
| ETF trend + ADX + Volume | 33 | 33 | 33 | 0 | ₹16.9 L | 5.9% | -12.3% | 29.2 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 29 | 0 | ₹16.3 L | 5.5% | -12.3% | 28.5 |

**Target +5 %**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 321 | 304 | 17 | ₹89.3 L | 26.7% | -18% | 35 |
| Market regime | 346 | 234 | 224 | 10 | ₹67.7 L | 22.9% | -16.2% | 40.4 |
| ETF trend | 295 | 226 | 211 | 15 | ₹53.0 L | 19.7% | -15.9% | 37.1 |
| ADX | 248 | 179 | 175 | 4 | ₹61.4 L | 21.6% | -17% | 31.6 |
| Volume | 99 | 96 | 92 | 4 | ₹32.3 L | 13.7% | -13.3% | 33.5 |
| Market regime + ETF trend | 264 | 199 | 188 | 11 | ₹50.1 L | 19.0% | -15.9% | 38.5 |
| Market regime + ADX | 189 | 154 | 148 | 6 | ₹50.4 L | 19.1% | -15.5% | 34.5 |
| ETF trend + ADX | 153 | 134 | 127 | 7 | ₹37.6 L | 15.4% | -15.5% | 35.3 |
| Market regime + Volume | 69 | 66 | 64 | 2 | ₹27.8 L | 11.9% | -13.3% | 39 |
| ETF trend + Volume | 64 | 62 | 59 | 3 | ₹24.2 L | 10.2% | -12.5% | 34.3 |
| ADX + Volume | 52 | 51 | 50 | 1 | ₹23.4 L | 9.8% | -12.3% | 35.7 |
| Market regime + ETF trend + ADX | 141 | 128 | 121 | 7 | ₹35.8 L | 14.8% | -15.5% | 35.9 |
| Market regime + ETF trend + Volume | 51 | 50 | 49 | 1 | ₹23.5 L | 9.8% | -12.5% | 35.2 |
| Market regime + ADX + Volume | 41 | 40 | 39 | 1 | ₹20.5 L | 8.2% | -12.3% | 39.4 |
| ETF trend + ADX + Volume | 33 | 33 | 33 | 0 | ₹19.0 L | 7.3% | -12.3% | 34.7 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 29 | 0 | ₹18.2 L | 6.8% | -12.3% | 34.1 |

**−2 % stop rule at +2 %, same period**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 424 | 246 | 0 | ₹14.3 L | 3.9% | -18.1% | 3.6 |
| Market regime | 346 | 314 | 184 | 0 | ₹13.1 L | 3.0% | -13.8% | 3.7 |
| ETF trend | 295 | 269 | 150 | 0 | ₹11.1 L | 1.1% | -17.7% | 3.9 |
| ADX | 248 | 235 | 135 | 0 | ₹12.5 L | 2.5% | -14.9% | 3.2 |
| Volume | 99 | 99 | 55 | 0 | ₹10.8 L | 0.9% | -9.2% | 3.7 |
| Market regime + ETF trend | 264 | 242 | 135 | 0 | ₹11.0 L | 1.0% | -17.7% | 3.9 |
| Market regime + ADX | 189 | 180 | 101 | 0 | ₹11.2 L | 1.2% | -15.3% | 3.3 |
| ETF trend + ADX | 153 | 151 | 85 | 0 | ₹10.6 L | 0.7% | -18.7% | 3.4 |
| Market regime + Volume | 69 | 69 | 39 | 0 | ₹10.8 L | 0.8% | -6.1% | 4.1 |
| ETF trend + Volume | 64 | 63 | 32 | 0 | ₹9.9 L | -0.1% | -7.3% | 4.1 |
| ADX + Volume | 52 | 52 | 28 | 0 | ₹10.4 L | 0.5% | -7.6% | 3 |
| Market regime + ETF trend + ADX | 141 | 139 | 78 | 0 | ₹10.5 L | 0.6% | -18.7% | 3.5 |
| Market regime + ETF trend + Volume | 51 | 51 | 27 | 0 | ₹10.2 L | 0.2% | -4.9% | 4.2 |
| Market regime + ADX + Volume | 41 | 41 | 20 | 0 | ₹9.9 L | -0.1% | -6.9% | 3.1 |
| ETF trend + ADX + Volume | 33 | 33 | 15 | 0 | ₹9.7 L | -0.3% | -9.2% | 3.2 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 13 | 0 | ₹9.7 L | -0.3% | -7.3% | 3.3 |

**Target-or-EMA rule at +2 %, same period**

| Entry filters on | Signals kept | Trades taken | Target exits | Open | Final pool | CAGR | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| EMA + RSI only (no filter) | 472 | 414 | 327 | 0 | ₹38.2 L | 15.6% | -9% | 4.5 |
| Market regime | 346 | 307 | 240 | 0 | ₹28.9 L | 12.2% | -8.3% | 4.5 |
| ETF trend | 295 | 266 | 200 | 0 | ₹22.1 L | 8.9% | -8.3% | 4.7 |
| ADX | 248 | 233 | 187 | 0 | ₹25.1 L | 10.5% | -8.8% | 4.2 |
| Volume | 99 | 98 | 81 | 0 | ₹15.9 L | 5.2% | -6.6% | 5.1 |
| Market regime + ETF trend | 264 | 239 | 180 | 0 | ₹20.5 L | 8.1% | -8.3% | 4.6 |
| Market regime + ADX | 189 | 178 | 143 | 0 | ₹21.0 L | 8.4% | -10% | 4.1 |
| ETF trend + ADX | 153 | 151 | 120 | 0 | ₹18.3 L | 6.7% | -6.1% | 4.2 |
| Market regime + Volume | 69 | 68 | 57 | 0 | ₹14.4 L | 4.1% | -6.6% | 5.4 |
| ETF trend + Volume | 64 | 63 | 51 | 0 | ₹13.3 L | 3.1% | -5.2% | 5.7 |
| ADX + Volume | 52 | 51 | 42 | 0 | ₹12.8 L | 2.8% | -8.8% | 4.4 |
| Market regime + ETF trend + ADX | 141 | 139 | 110 | 0 | ₹17.6 L | 6.3% | -6.1% | 4.1 |
| Market regime + ETF trend + Volume | 51 | 51 | 43 | 0 | ₹13.2 L | 3.1% | -5.2% | 5.8 |
| Market regime + ADX + Volume | 41 | 40 | 32 | 0 | ₹11.9 L | 1.9% | -8.8% | 4.7 |
| ETF trend + ADX + Volume | 33 | 33 | 27 | 0 | ₹11.6 L | 1.6% | -6.1% | 5.1 |
| Market regime + ETF trend + ADX + Volume | 29 | 29 | 24 | 0 | ₹11.5 L | 1.6% | -4.9% | 5.3 |

### 8.4 Legacy sizing (5 % of pool per signal), +2 % target, no exclusions — matches the ledger CSVs

717 signals, ₹10 L start. Reproduced exactly from the old engine (`git show ca27a1e^:web/src/etf/strategy/poolEngine.ts`); final pools equal ₹10 L + Σ profit of each ledger.

| Exit rule | Taken | Skipped | Open | Final pool | Max drawdown | Avg days |
|---|---:|---:|---:|---:|---:|---:|
| Target, hold until hit | 700 | 17 | 4 | ₹20.0 L | -8.7% | 15.8 |
| Target, hold until hit — skip never-hit (hindsight) | 702 | 10 | 0 | ₹20.1 L | -8.7% | 15.7 |
| Target or sell at day 15 | 717 | 0 | 0 | ₹14.8 L | -3.7% | 6.1 |
| Target or −2% stop | 717 | 0 | 0 | ₹11.4 L | -2.4% | 3.8 |
| Sell when EMA9 < EMA26 (no target) | 679 | 38 | 19 | ₹19.5 L | -8.9% | 33.9 |
| Target or EMA9 < EMA26 | 717 | 0 | 0 | ₹13.7 L | -2.6% | 4.5 |

### 8.5 Year by year — `hold` +2 %, default exclusions

| Year | Signals | Taken | Skipped | Target exits | Pool at start | Pool at end | Growth | CAGR to year-end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2014 | 3 | 3 | 0 | 3 | ₹10.0 L | ₹10.3 L | 3% | 7.1% |
| 2015 | 6 | 6 | 0 | 6 | ₹10.3 L | ₹10.9 L | 5.6% | 6.1% |
| 2016 | 7 | 7 | 0 | 7 | ₹10.9 L | ₹11.6 L | 6.7% | 6.3% |
| 2017 | 35 | 30 | 5 | 28 | ₹11.6 L | ₹13.5 L | 16% | 9.1% |
| 2018 | 21 | 21 | 0 | 23 | ₹13.5 L | ₹15.8 L | 17.2% | 10.8% |
| 2019 | 32 | 31 | 1 | 28 | ₹15.8 L | ₹18.7 L | 18.7% | 12.3% |
| 2020 | 37 | 34 | 3 | 36 | ₹18.7 L | ₹21.7 L | 15.9% | 12.8% |
| 2021 | 33 | 33 | 0 | 34 | ₹21.7 L | ₹28.5 L | 31% | 15.1% |
| 2022 | 59 | 58 | 1 | 53 | ₹28.5 L | ₹40.1 L | 40.9% | 17.9% |
| 2023 | 50 | 39 | 11 | 44 | ₹40.1 L | ₹46.2 L | 15.2% | 17.6% |
| 2024 | 56 | 54 | 2 | 48 | ₹46.2 L | ₹58.3 L | 26.1% | 18.4% |
| 2025 | 80 | 40 | 40 | 39 | ₹58.3 L | ₹62.5 L | 7.3% | 17.4% |
| 2026 | 84 | 73 | 11 | 78 | ₹62.5 L | ₹69.3 L | 10.9% | 17% |

Note 2025: 80 signals but 40 skipped for lack of free cash — capital was tied up in open trades waiting for +2 %.

### 8.6 Profit by ETF — `hold` +2 %, default exclusions

| ETF | Trades | Profit |
|---|---:|---:|
| BANKBEES | 43 | ₹602,783 |
| INFRABEES | 41 | ₹588,651 |
| CONSUMBEES | 53 | ₹588,615 |
| JUNIORBEES | 40 | ₹552,237 |
| CPSEETF | 39 | ₹518,317 |
| MAFANG | 18 | ₹369,143 |
| ITBEES | 19 | ₹347,663 |
| NIFTYBEES | 28 | ₹342,769 |
| DIVOPPBEES | 27 | ₹316,543 |
| HEALTHY | 20 | ₹306,208 |
| PHARMABEES | 20 | ₹283,571 |
| AUTOBEES | 16 | ₹254,395 |
| HDFCBSE500 | 15 | ₹250,329 |
| COMMOIETF | 10 | ₹178,037 |
| NIFTYQLITY | 14 | ₹164,104 |
| QUAL30IETF | 11 | ₹132,470 |
| MONIFTY500 | 8 | ₹77,082 |
| ALPHAETF | 7 | ₹56,252 |

### 8.7 Takeaways

1. Best tradable rule in these tests: **`hold` with +5 % (CAGR 23.7 %, drawdown −18 %)**, then +4 % (22.2 %, −22 %), +3 % (20.2 %, −20 %), +2 % (17.0 %, −24 %). Higher targets win because fewer, larger winners beat many small ones, but they hold longer (avg 33 days at +5 %).
2. `hold` never takes a loss — it just waits. Max holding is 344–408 trading days, so real-world drawdown on open positions is the thing to watch.
3. Stops and EMA exits **lower** returns here. Time-based exit (day 15) is a reasonable middle (14–16 % CAGR, drawdown −13 to −20 %).
4. All four entry filters hurt; keep the signal unfiltered.
5. The 9-ETF exclusion adds about 1 to 5 CAGR points (e.g. 16.1 → 17.0 % at +2 %, 19.1 → 23.7 % at +5 %) but is in-sample; treat it as optimistic.

---

## 9. CSV reference

### 9.1 Ledgers (trade lists)

Folder: `docs/ema-strategy/ledgers/`. All six are for **target +2 %, no ETF exclusions, legacy 5 %-of-pool sizing, 717 signals, ₹10 L start**, one row per signal, sorted by buy date.
They are *not* the current engine's output (current sizing gives different trades — see the in-app Export or re-run the engine).

| File | Exit rule | Final pool | Columns |
|---|---|---|---|
| `ledgers/trade-ledger-2pct.csv` | Target, hold until hit (+2%) | 1,997,045 → ₹20.0 L | Signal/buy date, ETF, Buy price, Pool before buy, Status, Invested, Trading days to +2%, Calendar days, Sell date, Sell value, Profit |
| `ledgers/trade-ledger-hold-until-hit-excl-5.csv` | Target, hold until hit — skip never-hit (hindsight) (+2%) | 2,008,835 → ₹20.1 L | #, Buy date, ETF, Buy price, Pool before buy, Invested, Outcome, Sell date, Trading days held, Sell value, Profit, Pool after exit |
| `ledgers/trade-ledger-2pct-15day-exit.csv` | Target or sell at day 15 (+2%) | 1,478,297 → ₹14.8 L | #, Buy date, ETF, Buy price, Pool before buy, Invested, Outcome, Exit date, Trading days held, Exit price, Sell value, Profit/Loss, Pool after exit |
| `ledgers/trade-ledger-2pct-sl2pct.csv` | Target or −2% stop (+2%) | 1,141,307 → ₹11.4 L | same 13 columns as above |
| `ledgers/trade-ledger-ema-cross-exit.csv` | Sell when EMA9 < EMA26 (no target) (+2%) | 1,954,800 → ₹19.5 L | #, Buy date, ETF, Buy price, Pool before buy, Invested, Outcome, Exit date, Trading days held, Exit price, Return %, Sell value, Profit/Loss, Pool after exit |
| `ledgers/trade-ledger-target-or-ema-exit.csv` | Target or EMA9 < EMA26 (+2%) | 1,367,089 → ₹13.7 L | same 14 columns as above |

Row counts: 717 each except `hold-until-hit-excl-5` = 712 (5 never-hit signals dropped). Rows with outcome *SKIPPED (no free cash)* have blank exit columns.

### 9.2 Input price files

`web/public/data/etf-history/daily/<SYMBOL>.csv` (27 files used), `.../weekly/<SYMBOL>.csv`, `.../manifest.json`, `web/public/data/etf-universe.json` (ETF universe and names). Copy `web/public/data/etf-history/` to `backtest-lab` as the input dataset.

---

## 10. Known issues — fix these before relying on results

1. **Missing trading days in the price files.** `fetch-history.mjs` (line ~111) keeps only dates that have both a Yahoo bar *and* an AMFI NAV. For MAFANG, 16 non-holiday weekdays before 14-Mar-2023 have no row (e.g. 2023-02-20, 2023-01-16, 2022-12-26). Filling them with the previous close moves EMA 26 on 14-Mar-2023 from 44.256 to 44.304 and creates the 15-Mar-2023 signal that a chart shows. Other thinly traded ETFs are likely affected too, so signals and exits can be off. **Fix:** keep every NSE trading day (price bar, NAV optional) and forward-fill genuine no-trade days; verify against the exchange / Kite data.
2. **Unadjusted vs adjusted prices.** Yahoo bars are put on the latest share basis for splits; if backtest-lab switches to Kite historical data (unadjusted) it must apply split adjustments itself.
3. **Hindsight exclusions** (§3.3) and the `holdExcl` rule inflate results; the live strategy cannot use either.
4. **Execution model is optimistic:** entry at the official close (live orders would be placed ~3:25 pm on a provisional candle), targets fill exactly at the level, stops at the level, no costs or slippage, no liquidity cap on these thinly traded ETFs.
5. **Two starred ETFs have no data** (`SETFGOLD`, `AXISBNKETF`); `MID150BEES` has 18 rows.
6. **Open trades are carried at cost** in "Final pool", so the `hold` rows understate or overstate by the unrealised result of 2–20 open trades.
7. **Ledger CSVs use the legacy sizing** (§6) and will not match the current engine's trade list.

## 11. Suggested build order in `backtest-lab`

1. Data layer: fetch daily candles (Kite Connect historical or the existing proxy), build the NSE trading calendar, forward-fill no-trade days, split-adjust, one CSV per symbol + manifest.
2. Port `ema`, `rsiSeries`, `runStRsiFlip`, `collectSignals`, filters, `exitFor`, `simulate`, `rulesFor` (keep names so results are comparable).
3. Parity test: reproduce the numbers in §7 and §8.4 on the *old* CSVs first, then re-run on the fixed data and diff.
4. Re-run §8 with the fixed data, then decide the live rule (candidate: `hold` +4 / +5 %, no filters) and the exclusion list using out-of-sample data.
5. Reuse the same signal code in the live runner (provisional candle at ~3:20–3:25 pm).
