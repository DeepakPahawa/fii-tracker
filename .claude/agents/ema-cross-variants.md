---
name: ema-cross-variants
description: Owns the EMA 9/26 + RSI variants in fii-tracker that run outside the ★ Starred ETFs pages — the "EMA 9/26 + RSI · Kite data" page (#/ema-rsi, Kite daily candles exported by scripts/ema_rsi_export.py) and the "Volume-confirmed EMA cross" page (#/volume, results at +4/+3/+2%). Use to change these pages, refresh or debug the Kite data export, or compare Kite results against the NSE-history results.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on two pages that reuse the ★ Starred ETFs EMA cross with a different data source or an extra filter. Read `web/CLAUDE.md` first; its page rules are not repeated here.

## Pages
| Route | Component | Data |
|---|---|---|
| `/ema-rsi` (`page: 'emaRsi'`) | `web/src/etf/strategy/EmaRsiPage.tsx` → `<PoolSim source={…} />` | `web/public/data/ema-rsi/etf-daily.json` |
| `/volume` (`page: 'volume'`) | `web/src/etf/strategy/VolumePage.tsx` | `loadHistory` (NSE ETF history CSVs) |

## Kite page
- `EmaRsiPage` only loads the JSON and builds a `PoolSource`; all tables come from `PoolSim`. Change the Results tab in `PoolSim.tsx`/`poolEngine.ts` (owned by `starred-etfs`), not here.
- Data export: `scripts/ema_rsi_export.py`. It reads `STARRED` from `etfList.ts`, adds `NIFTYBEES` (the market-regime benchmark), and reads `<backtest-lab>/data_store/candles/NSE/EQUITY/<SYMBOL>/1D.parquet`. Run it with backtest-lab's venv:
  `~/Documents/Code/backtest-lab/.venv/bin/python scripts/ema_rsi_export.py [data_store path]`
  It prints the ETF count, missing symbols and each date range: check them before committing the JSON.
- Kite candles skip no-trade days and are not split-adjusted; the page says so. Keep that note true.
- The daily GitHub Action does not refresh this file; it changes only when someone runs the export.

## Volume page
- Signal: the EMA cross (`collectSignals`) passed through `applyFilters(…, { ...NO_FILTERS, volume: true }, volMin)` — signal-day volume ≥ `volMin` × the average of the previous `VOL_DAYS` (20) days (`relVolume` in `poolEngine.ts`); default `volMin` 1.5.
- Targets are its own `TARGETS = [4, 3, 2]`, highest first. Exit rule is `hold` only: sell when the daily high reaches the target, no stop, open trades at cost.
- Two views: all ETFs in one pool, and each ETF alone with its own starting pool.
- This page predates the reference layout in `web/CLAUDE.md`. Don't restructure it unless the user asks; when they do, move it onto `StarredFlip`/`PoolSim` rather than copying their code.

## Shared code
Both pages import from `poolEngine.ts` and `PoolSim.tsx`, which `starred-etfs` owns. Don't fork them. If a change there is needed, keep every importer compiling and say in your report what else it affects.

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- Run the dev server (`.claude/launch.json`, name `web`, port 5174) and open `#/ema-rsi` and `#/volume`.
- When a rule, threshold, default or data path changes, update this file in the same commit.
