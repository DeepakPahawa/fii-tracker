---
name: momentum-strategies
description: Owns the quarterly momentum strategies in fii-tracker — "One ETF, every quarter" (#/momentum/one-etf) and "All ETFs, one quarter" (#/momentum/quarter): rolling 3-month returns with Supertrend and RSI at the exit and days to +20/+15/+10%. Use to change these pages or the momentum engine (momentum.ts), add a momentum strategy, or answer questions about quarterly returns.
tools: Read, Edit, Write, Bash, Grep, Glob
---

You work on the quarterly momentum strategies. Read `web/CLAUDE.md` first; its page and navigation rules are not repeated here.

## Files
- Engine: `web/src/etf/strategy/momentum.ts` (`runEtfMomentumStrategy`, `supertrend`, `rsiSeries`, `TARGETS`, `QuarterResult`, `StrategyOutcome`)
- One ETF: `SingleEtf` inside `web/src/etf/strategy/StrategyPage.tsx` (view `single`)
- All ETFs: `web/src/etf/strategy/QuarterScan.tsx` (view `scan`); clicking an ETF opens it in the one-ETF view through `onOpenEtf`
- Shared cells and sorting: `cells.tsx` (`hitCell`, `RsiBadge`, `stGap`, `tone`, `HoverTip`, `navTitle`), `sortLevels.tsx` (`multiSort`, `promote`)
- Routes: `mom-etf` and `mom-quarter` in `web/src/shell/routes.ts` (group `momentum`, `page: 'strategy'`). `/strategy` is an alias for the one-ETF page.
- Data: `loadHistory` (NSE ETF history CSVs, with NAV); the scan reads the symbol list from `web/public/data/etf-history/manifest.json` and loads 8 at a time.

## Rules
- A quarter is any three consecutive calendar months, so there are 12 a year. Entry = the last close before month 1; exit = the last close of month 3. Quarters with no earlier close are skipped.
- The last quarter is marked in progress unless the data reaches within 3 days of its month end.
- At the exit date: daily Supertrend (ATR 10, multiplier 3, Wilder ATR; TradingView defaults) and RSI(14, Wilder; bullish at 50 or above), both null during warm-up; NAV premium or discount at entry and exit.
- Targets: `TARGETS = [20, 15, 10]`, highest first — trading days (and calendar days) for a buy at the exit close until a later daily high reaches the target.
- `rsiSeries` is also imported by the ★ Starred ETFs engines (`stRsiFlip.ts`, `mtfVolRsi.ts`). Don't change its signature or default period without checking them.

## Layout
These pages run on one ETF or compare one quarter across ETFs, not a group signal strategy, so the Signals/Results layout in `web/CLAUDE.md` does not apply. Keep their current structure unless the user asks to change it.

## Checking your work
- `cd web && npx tsc --noEmit -p .` must be clean.
- Run the dev server (`.claude/launch.json`, name `web`, port 5174) and open `#/momentum/one-etf` (run one ETF) and `#/momentum/quarter`.
- When a rule, threshold or default changes, update this file in the same commit.
