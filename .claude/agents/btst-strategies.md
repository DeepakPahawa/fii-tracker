---
name: btst-strategies
description: Owns the BTST (buy today, sell tomorrow) strategies in fii-tracker — A Breakout thrust, B Volume thrust, C 52-week-high thrust on the top 50–250 most-traded NSE stocks — covering the signal export (scripts/btst_export.py), the simulation engine (btstEngine.ts) and the page (BtstPage.tsx, #/btst/a|b|c). Use to add or change a BTST strategy, its exits, costs or universe, refresh the signal data, or answer questions about BTST results.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on the BTST strategies. Read `web/CLAUDE.md` first; its page and navigation rules are not repeated here.

## Files
- Export: `scripts/btst_export.py` → `web/public/data/btst/signals.json`
- Engine: `web/src/etf/strategy/btstEngine.ts` (`simulate`, `STRATEGIES`, `Params`, `Trade`, `Result`)
- Page: `web/src/etf/strategy/BtstPage.tsx`, one component for all three strategies (`strategy` prop)
- Routes: `btst-a`, `btst-b`, `btst-c` in `web/src/shell/routes.ts` (group `btst`, `page: 'btst'`, `view` = the key). `/btst` is an alias for `/btst/c`.

## Signals (computed in the export, at the close of day D)
- Universe: NIFTY 500 from backtest-lab, ranked each day by trailing 1-year median traded value (close × volume); kept if rank ≤ 250 (`MAX_RANK`). The page filters further to Top 50 / 100 / 200 / 250.
- A: close > 20-day high, up > 3% on the day, close > 200-day average.
- B: volume > 2× its 20-day average, up > 3%, close > 200-day average.
- C: close ≥ 98% of the 52-week (250-day) high, up > 3%, volume > 1.5× its 20-day average.
- From 2016-12-01. Rows where any next-day price or the day's return moves more than 25% are dropped as unadjusted splits or glitches.
- Each row: `day, exitDay, sym, rank, entry, nOpen, nHigh, nLow, nClose` (indices into `dates`/`syms`). The engine ignores trailing columns, so adding a column is safe; reordering is not.
- A new strategy needs both sides: a mask in the export's `S` dict and an entry in `STRATEGIES`, plus a route.
- Run the export with backtest-lab's venv: `~/Documents/Code/backtest-lab/.venv/bin/python scripts/btst_export.py [data_store path]`. It prints the signal count per strategy; check them before committing the JSON. The daily Action does not refresh it.

## Simulation rules (`btstEngine.ts`)
- Buy at the signal-day close, sell the next session. Exit mode `open`: sell at the next open. Mode `bracket`: target or stop at the open first, then the stop if the day's low touches it (**the stop is assumed to come first when both are touched**), then the target, else the close.
- Slot sizing (see web/CLAUDE.md): the pool is split into `slots` equal slots; each day the most-traded signals take one slot each and a trade's P&L stays in its slot; whole shares only.
- Costs are a round-trip % of the invested value (default 0.35%). Unlike the ETF pool engine, BTST does charge costs.
- Weekday filter: "Skip Friday" drops buys that carry the weekend.
- Defaults: Top 250, ₹10,00,000, exit at open, target 1%, stop 1.5%, max 20% per trade.

## Layout
`BtstPage` is an overnight strategy with its own engine and a page that predates the reference layout in `web/CLAUDE.md`. Keep its current structure unless the user asks to change it. A new BTST-style page reuses `BtstPage` and `btstEngine`, not the ETF `poolEngine`.

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- Run the dev server (`.claude/launch.json`, name `web`, port 5174) and open `#/btst/a`, `#/btst/b`, `#/btst/c`.
- When a rule, threshold, default or column changes, update this file in the same commit.
