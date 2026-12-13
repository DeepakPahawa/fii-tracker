# ETF strategies: to-do

## Bank ETF trades: only while Nifty is above its 50-day SMA

**Rule:** take an EMA 9/26 + RSI buy signal on a banking ETF (sector Banking, Banking – PSU or Banking – Private, e.g. BANKBEES, PSUBNKBEES, BNKETFAXIS, PVTBANIETF) only when NIFTYBEES closes **above its 50-day simple moving average (SMA)** on the signal day. If Nifty is at or below its 50-day SMA, skip the signal. Other sectors are not affected.

**Why:** the BANKBEES signals that took months to reach +4% / +5% (Dec 2022, Nov 2024, Jan–Feb 2026, Aug–Sep 2026) mostly fired while Nifty was below its 50-day average. A bank ETF crossing up while the wider market is weak tends to be a short bounce: the price fell 7–17% before it recovered. The existing market-regime filter (Nifty above its 200-day average) does not catch these because the 200-day average moves too slowly.

**Status:**
- [x] Added as an optional entry filter, "Banking ETFs: NIFTYBEES > 50-day avg", in "Entry filters compared" on every group strategy's Results tab (`Filters.bankMarket`, `MARKET_SHORT_DAYS` in `web/src/etf/strategy/poolEngine.ts`).
- [ ] Watch it on new data before making it the default for banking ETFs: the rule was found by looking at the same history it was tested on.
- [ ] Decide whether to switch it on by default on the ★ Starred ETFs pages.
- [ ] Try it on the Signal research pages (`web/src/research/`) against other trend-end filters.

## Other ideas for BANKBEES from the same analysis

- [ ] Lower target (+3% / +4%) for low-volatility ETFs like BANKBEES.
- [ ] Early exit: sell if +2% is not reached within 10 trading days.
- [ ] Ignore a repeat signal on the same ETF within ~15 days while the earlier one is still open.
