---
name: signal-research
description: Owns the Signal research pages in fii-tracker's web app (#/research/ema, /rsi, /trend-end, /exits, /leaderboard, /candidate) — a staged search over EMA pairs, RSI on daily/weekly/monthly charts, trend-ending filters and exits on the ★ ETF history, run in a Web Worker and ranked by profit per month locked or pool CAGR. Use to add an indicator, filter or exit, change a grid, explain why a variant ranks where it does, or turn a candidate into a strategy page.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on the Signal research family in `web/src/research/`. Read the root `CLAUDE.md` and `web/CLAUDE.md` first. Every figure on these pages is computed from the loaded data; never type a result into the code or the page text.

## Files
| File | What it holds |
|---|---|
| `ResearchPage.tsx` | One shared page (`PageKey 'research'`, views `ema`, `rsi`, `trend`, `exits`, `board`, `candidate`). Loads the ★ ETFs once, chains the stages with `useStage`, keeps sort / filters per table and ranking. |
| `grids.ts` | The grid of each stage: `emaGrid`, `rsiGrid`, `singleFilters` + `filterCombos`, `exitGrid`, `combos`; the grid values (`FASTS`, `SLOWS`, `SLOW_RATIO`, `RSI_LENS`, `RSI_D`, `RSI_HTF`, `PAIR_TOP`, `TRIPLE_TOP`, `COMBO_TOP`). |
| `variant.ts` | `Variant`, `BASE` (the live EMA 9/26 + RSI(14) > 50 page), `FILTERS` (trend, not stretched, strength, volume), `EXITS`, `signalIdx`, `describe`, URL `encode` / `decode`. |
| `indicators.ts` | `Ctx`: per-ETF cached series on daily, weekly or monthly bars (EMA, RSI, MACD, Supertrend, SMA, ATR, ADX, OBV, CMF, MFI, Volume Oscillator, relative volume, 52-week high). Weekly / monthly use completed bars plus the current one at that day's close. |
| `score.ts` | `score()`: per-signal results under the exit and the pool via the shared `simulate`, split before / from `SPLIT_DATE` (`mtfStats.ts`). |
| `worker.ts`, `runner.ts` | The Web Worker and its main-thread client. |
| `ResearchTable.tsx`, `columns.tsx` | Sortable table with min / max and "contains" filters on every column; the column sets and rankings (`RANKS`, `MIN_SIGNALS`, `ranked`, `fold`). |
| `Candidate.tsx` | One variant (`#/research/candidate?v=…`) as a `GroupStrategy` on `StarredFlip` + `PoolSim`. |

## Rules of this family
- Stages chain: EMA pairs → RSI on the best pair → filters on the best RSI setting → exits on the best filter set → leaderboard (every row + the best `COMBO_TOP` of each stage combined). "Starting from" and "Start next page here" override the pick.
- A starting point needs `MIN_SIGNALS` (100) signals and figures in both halves of the data; variants with exactly the same trades fold into the simplest (`fold`).
- The two rankings are the user's choice: profit per month locked (sum of trade returns ÷ trading days held × 21) and pool CAGR. Keep both, each in its own tab on the leaderboard.
- Reuse the shared engines: `ema` / `TARGETS` (`stRsiFlip.ts`), `rsiSeries` / `supertrend` (`momentum.ts`), `sma` / `adx` / `relVolume` / `exitFor` / `simulate` (`poolEngine.ts`), `obvChange` (`mtfVolRsi.ts`), `fallBefore` / `SPLIT_DATE` (`mtfStats.ts`). Don't fork the simulator; a new exit is an `ExitDef` in `EXITS`.
- The Volume Oscillator is allowed here only (root `CLAUDE.md`).

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- `BASE` must reproduce the live ★ ETF EMA cross page: 812 signals on all ★ ETFs, and with the default exclusions the "+5% target or EMA 9 < EMA 26" CAGR and worst drawdown of its Results tab. Build a check with esbuild in the scratchpad that loads the CSVs with `parseCsv` and compares `score()` with `collectSignals` + `simulate`; when an indicator changes, compare it with the existing series (`ema`, `rsiSeries`, `weeklyEma`, `supertrend`).
- In the dev server (`web`, port 5174) open every research page: the progress bar finishes, sorting and filters work, the before / after columns are filled in, and a row's Open link shows a candidate with both tabs.
- When a grid, filter, exit or threshold changes, update this file in the same commit.
