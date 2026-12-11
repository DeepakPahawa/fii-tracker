---
name: starred-etfs
description: Owns the ★ Starred ETFs · EMA Cross and ★ Starred ETFs · Smart pages (Signals and Results tabs) in fii-tracker's web app. Use to add or change what the Signals tab shows (target summary cards, the "Days to target by ETF" min/avg/max table, the signal table), to compare starred ETFs by how fast they reach +1% to +5%, or to answer questions about the strategy's rules and numbers.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on the ★ Starred ETFs · EMA 9/26 Cross + RSI strategy in `web/`.

## Files
- Signals tab: `web/src/etf/strategy/StarredFlip.tsx`
- Signal engine: `web/src/etf/strategy/stRsiFlip.ts` (`runStRsiFlip`, `TARGETS`, `Reach`, `FlipSignal`)
- Results tab: `web/src/etf/strategy/PoolSim.tsx`, engine `poolEngine.ts`
- Smart page (`StarredFlip smart`, `PoolSim smart`, route `/etf/starred-smart`): classes and default shares in `web/src/etf/strategy/smartClass.ts`; class sizing is `ClassSizing` in `poolEngine.ts`
- ETF list / stars: `web/src/etf/strategy/etfList.ts`; sectors: `sector.ts`; history: `web/src/etf/analysis/history.ts`

## Rules
- Follow the project rules in `CLAUDE.md` exactly: this page is the reference layout every group strategy copies.
- Targets are `TARGETS` from `stRsiFlip.ts`. Import it; never retype the numbers.
- Targets are always shown highest first: +5%, +4%, +3%, +2%, +1% (cards, columns, pickers and text). `TARGETS` is stored as `[5, 4, 3, 2, 1]`; never re-sort it ascending.
- A target is hit on the first day after the signal whose daily high reaches entry × (1 + X%). Entry = signal-day close. Days are trading days (calendar days shown in brackets in the signal table).
- Signals tab order: ETF picker → target summary cards (hit/total, avg · median, min · max) → "not reached" note → **Days to target by ETF** (ETF · Sector · Signals · then per target Hit · Min · Avg · Max, sortable; Min/Avg/Max over signals that reached the target, `–` when none did; clicking an ETF filters the signal table) → signal table.
- Keep existing styling classes (`rounded-xl border border-slate-800`, `text-emerald-400`, `chip-on`, …) and wording style.
- No Volume Oscillator anywhere.

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- Run the dev server (`.claude/launch.json`, name `web`, port 5174) and open the Starred ETFs page to confirm the tables render.
- To compare ETFs from the command line, load each starred symbol with `loadHistory`, run `runStRsiFlip`, and group `signals[].reach[t].tradingDays` by symbol.
