---
name: starred-etfs
description: Owns the ★ Starred ETFs EMA 9/26 cross family in fii-tracker's web app — the EMA cross, Smart and Multi-timeframe + volume pages (Signals and Results tabs), the one-ETF EMA cross page, and the shared signal and pool engines (stRsiFlip, StarredFlip, PoolSim, poolEngine) every group strategy reuses. Use to add or change these pages, add a new group strategy on the reference layout, compare starred ETFs by how fast they reach +1% to +5%, or answer questions about the strategy's rules and numbers.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on the ★ Starred ETFs · EMA 9/26 cross + RSI family in `web/`. Read `web/CLAUDE.md` first: this family is the reference layout it describes, and its rules (tabs, columns, targets highest first, line charts for pool value) are not repeated here.

## Pages (routes in `web/src/shell/routes.ts`, all `page: 'strategy'`, mounted by `StrategyPage.tsx`)
| Route | View | Component | Signal engine |
|---|---|---|---|
| `/etf/starred` | `starred` | `tunedStrategy.tsx` (a `GroupStrategy` with EMA fast / slow, RSI period / level inputs) + `PoolSim.tsx` | `runStRsiFlip(rows, settings)` (`stRsiFlip.ts`) |
| `/etf/starred-smart` | `smart` | `StarredFlip smart` + `PoolSim smart` | same, pool sized by class (`smartClass.ts`) |
| `/etf/starred-mtf` | `mtf` | `mtfStrategy.tsx` (a `GroupStrategy` passed to `StarredFlip`) | `mtfEngine[mode]` (`mtfVolRsi.ts`) |
| `/etf/starred-821` | `regime` | `regimeStrategy.tsx` (a `GroupStrategy` passed to `StarredFlip`) | `regimeEngine(market)` (`regimeCross.ts`) |
| `/etf/starred-underlying` | `underlying` | `underlyingStrategy.tsx` (a `GroupStrategy` passed to `StarredFlip`) | `underlyingEngine(rows, banking, all)` |
| `/etf/starred-dip` | `dip` | `dipStrategy.tsx` (a `GroupStrategy` with a fall-level picker and its own `targets`) | `runDip(rows, fall)` (`dipTrend.ts`) |
| `/etf/ema-cross` | `flip` | `FlipStrategy.tsx` (one ETF, no pool) | `runStRsiFlip` |

All files are in `web/src/etf/strategy/` unless noted.

## Shared engine (you own it; other families reuse it)
- Signal engine: `stRsiFlip.ts` — `EMA_FAST` 9, `EMA_SLOW` 26, `RSI_MIN` 50, `FlipSettings` / `DEFAULT_SETTINGS` (9 / 26, RSI 14 > 50; `runStRsiFlip`'s optional second argument, so every other caller keeps the reference rule), `TARGETS`, `reachFrom`, `fwd10`, `summarize`, `FlipSignal`, `Reach`.
- Signals tab shell: `StarredFlip.tsx`, generic over `GroupStrategy<S>` (`name`, `rule`, `controls`, `note`, `run`, extra `columns`, `pool`). A new group strategy is a new `GroupStrategy`, like `mtfStrategy.tsx`; don't fork `StarredFlip`.
- Results tab: `PoolSim.tsx` (takes `source?: PoolSource` and a pool engine) on `poolEngine.ts` (`collectSignals`, `simulate`, `rulesFor`, `FILTER_COMBOS`, `ClassSizing`, `DEFAULT_EXCLUDED`).
- ETF list and stars: `etfList.ts` (`STARRED`); sectors: `sector.ts`; prices: `loadHistory` in `web/src/etf/analysis/history.ts` (reads `web/public/data/etf-history/daily/<SYMBOL>.csv`, refreshed by `fetch-daily.yml` via `web/etf-proxy/fetch-history.mjs`). Prices are the official NSE bhavcopy bars from 2019-10 on (`fetch-nse-bhav.mjs`, cached in `etf-history/nse/`, old tickers mapped by `NSE_ALIASES` in `history.mjs`) and Yahoo before that; Yahoo's zero-volume bars are fillers (flat at the last price or the NAV) and are dropped, because they fake EMA crosses. STARRED uses current tickers (SBIGOLD, BNKETFAXIS).
- `collectSignals(…, pair)`, `PoolSignal.pair` / `.target`, `rulesFor(t, pair)` and `exitCondition(…, pair)` take the EMA pair (default `DEFAULT_PAIR` 9/26), so the "EMA fast < EMA slow" exit and its wording follow the entry; `simulate` also takes a custom `ExitFn`. The `signal-research` pages rely on these.
- `GroupStrategy.targets` (and `PoolSignal.targets` for the Results picker) let a strategy measure its own target list, highest first; left out, it is `TARGETS`. `GroupStrategy.extra` adds a Signals-tab section after the target cards, built from the loaded data.
- `ema-cross-variants` (`EmaRsiPage`, `VolumePage`) imports `PoolSim` and `poolEngine`. Changing an exported name, type or default breaks those pages: grep for the importers and keep them compiling.

## Strategy facts
- Entry: daily EMA 9 crosses above EMA 26 (previous day EMA 9 ≤ EMA 26) with RSI(14) > 50; buy at the signal-day close.
- The EMA cross page's inputs (EMA fast 2–100, EMA slow 3–300 and longer than fast, RSI period 2–50, RSI above 1–99) apply on Run / Enter, recalculate both tabs and the "EMA fast < EMA slow" exit, and are kept in `localStorage` (`starred.settings`); Reset returns to the defaults. Smart, MTF, 8/21 and the one-ETF page keep the reference rule.
- MTF + volume adds three filters — close above the 50-day average, weekly EMA 9 ≤ weekly EMA 26 (the weekly trend only starting to turn), OBV up over 20 days measured in 50-day-average volume — in mode `all` (all 3) or `two` (any 2). Weekly EMAs use completed weeks plus the current week at the signal-day close, so no later data leaks in. Every figure in the page's note is worked out from the loaded data by `mtfStats` (`mtfStats.ts`, on `scanMtf` from `mtfVolRsi.ts`): falls of `DEEP_FALL` 10% before +5% and `DIP_FALL` 5% before +3%, each filter held against failed, the halves before and from `SPLIT_DATE` 2021-01-01, and the pool at +5% with the default exclusions. A group strategy's `note` may be a function of the loaded data for this.
- EMA 8/21 + market filter: daily EMA 8 crosses above EMA 21 with RSI(14) > 50, only while NIFTYBEES closes above its 200-day SMA (`TREND_DAYS`); Results opens on "+5% target or EMA 8 < EMA 21" (`PoolSignal.rule` / `.target` / `.pair`). Picked on the Signal research pages; its note scores it against the EMA 9/26 page with the research `score()`, live. Its signals must equal the research variant `{ fast 8, slow 21, filters ['regime'] }`.
- Underlying > 50-day: the reference EMA 9/26 + RSI 14 > 50 signal, kept only when Banking ETFs see NIFTYBEES above its `MARKET_SHORT_DAYS`-day SMA and every other ETF sees its own NAV above the NAV's `UNDERLYING_DAYS`-day SMA (`navSma`); no signal until the sector list has loaded. Its note counts the signals kept per group from the loaded data.
- 3% down + EMA + RSI (name as the user gave it): while daily EMA 50 > EMA 200, the peak is the highest close since EMA 50 crossed above EMA 200 on a day with RSI(14) > 50; a signal is the first close at least `fall`% below that peak while EMA 50 is still above EMA 200, firing again only after a new peak. Each of `FALLS` 8–15% is its own signal set (picked on the page; the "Days to target by fall level" table shows all). Targets are `DIP_TARGETS` +10% to +2% (the user asked for them, overriding the +1% to +5% rule). RSI is read at the peak because on the signal day it is almost never above 50 after such a fall. Results exits use EMA 50 < EMA 200 and open on +5%.
- Smart: ETFs graded by the most trading days any signal took to reach +5% (First ≤ 100, Second 101–200, Third 201+ or never; `CLASS_LIMITS`), default shares `DEFAULT_SHARES` 75 / 50 / 25.
- Entry filters (`Filters` in `poolEngine.ts`, every combination in `FILTER_COMBOS`): market regime (NIFTYBEES > its 200-day SMA), ETF trend, ADX, volume, and `bankMarket`: for Banking-sector ETFs only (`isBankingSector` in `sector.ts`), NIFTYBEES must close above its `MARKET_SHORT_DAYS` (50) day **SMA**; other sectors always pass. Open items for it are in `etf-strategies-todo.md`. `underlying` is its counterpart for every non-banking ETF: the ETF's NAV (its underlying index or asset, free of the exchange premium) must be above the NAV's `UNDERLYING_DAYS` (50) day SMA (`navSma`); banking ETFs always pass it.
- The EMA cross page (`tunedStrategy.tsx`) keeps a signal only when its sector condition holds (`entryConditions.ts`, tick box "Sector entry conditions", on by default): Banking → NIFTYBEES above its `MARKET_SHORT_DAYS`-day SMA; Broad Market, Mid / Small Cap, Factor / Strategy, Gold, Silver → ETF ADX(`ADX_DAYS`) > `ADX_MIN`; other sectors → none. Engines get `ctx = { symbol, all }` as a second argument (`EngineContext`), so wrap engines that take other options (`defaultEngine`). Why and per-ETF findings: `etf-strategies-todo.md`.
- `DEFAULT_EXCLUDED` holds the 9 weakest ETFs; the "Reset" chip restores it.
- `HIGH_PERFORMER_EXCLUDED` (FMCGIETF, GOLDBEES, MID150BEES, NV20BEES, SBIGOLD, SENSEXIETF, SILVERBEES, picked by the user) is set by the Results tab's "High-performer ETFs" chip (`isExactlyExcluded` lights it).

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- Run the dev server (`.claude/launch.json`, name `web`, port 5174) and open each page you touched, both tabs, to check the tables render and the numbers look sane.
- To compare ETFs from the command line, load each starred symbol with `loadHistory`, run `runStRsiFlip`, and group `signals[].reach[t].tradingDays` by symbol.
- When a rule, threshold or default changes, update this file in the same commit.
