# ETF strategies: to-do

Figures below are from a one-off study on the data up to 2026-11-30 (EMA 9/26 cross + RSI 14 above 50, entry at the signal-day close). A **bad trade** is a signal whose daily high took more than 60 trading days to reach +5%, or never did. The pages work out their own figures from the data when they run; these numbers are only the record of why each rule was chosen.

## Sector entry conditions (on the ★ Starred ETFs · EMA cross page)

The EMA cross page now keeps a signal only when the condition for its ETF's sector also holds on the signal day. A tick box on the page, "Sector entry conditions", turns them off to show every signal. The code is in `web/src/etf/strategy/entryConditions.ts` and `tunedStrategy.tsx`.

| Sector group | Condition | Why the slow trades happened |
|---|---|---|
| Banking (BANKBEES, BNKETFAXIS, PSUBNKBEES, PVTBANIETF) | NIFTYBEES closes above its 50-day SMA | The bank ETF crossed up while the wider market was weak, so the move was a short bounce. In 16 of 24 bad banking trades, Nifty was below its 50-day SMA. |
| Broad market, mid / small cap, factor ETFs, gold, silver | ADX (14) of the ETF above 20 | The cross came in a sideways, trendless market (low ADX), so the price chopped around the averages instead of trending. In 68 of 101 bad trades in this group, ADX was 20 or below. |
| Every other sector (auto, IT, pharma, FMCG, consumption, infra, CPSE, metal, defence, manufacturing, commodities, global) | No extra condition | The slow trades here mostly came while the ETF's own 50-day SMA was still falling, i.e. a bounce inside a downtrend. A filter on that removed more fast winners than slow trades in the pool simulation, so it was left out (see below). |

### Per-ETF findings

"Before → after" is signals, then the share of bad trades. "Bad trades had" counts, for the bad trades only, how many had ADX ≤ 20, Nifty below its 50-day SMA, and the ETF's own 50-day SMA falling. The last figure is the median worst fall before +5% was reached.

| ETF | Condition | Before → after | Bad trades had: ADX ≤ 20 · Nifty < 50-day · own 50-day falling · median fall |
|---|---|---|---|
| ALPHAETF | ADX | 14 (57%) → 4 (25%) | 7/8 · 2/8 · 6/8 · −21.0% |
| AUTOBEES | none | 13 (23%) | 1/3 · 2/3 · 3/3 · −16.0% |
| BANKBEES | Nifty 50-day | 44 (18%) → 30 (7%) | 4/8 · 6/8 · 2/8 · −10.0% |
| BNKETFAXIS | Nifty 50-day | 27 (19%) → 17 (0%) | 2/5 · 5/5 · 2/5 · −9.5% |
| COMMOIETF | none | 12 (17%) | 2/2 · 0/2 · 2/2 · −13.5% |
| CONSUMBEES | none | 39 (18%) | 2/7 · 2/7 · 5/7 · −13.3% |
| CPSEETF | none | 35 (20%) | 3/7 · 1/7 · 6/7 · −26.4% |
| DIVOPPBEES | ADX | 25 (12%) → 15 (7%) | 2/3 · 1/3 · 3/3 · −12.5% |
| FMCGIETF | none | 21 (38%) | 4/8 · 2/8 · 6/8 · −25.1% |
| GOLDBEES | ADX | 43 (16%) → 27 (11%) | 4/7 · 2/7 · 3/7 · −6.0% |
| HDFCBSE500 | ADX | 16 (44%) → 6 (50%) | 4/7 · 4/7 · 5/7 · −14.6% |
| HDFCSML250 | ADX | 12 (50%) → 6 (33%) | 4/6 · 3/6 · 5/6 · −21.3% |
| HEALTHY | none | 22 (5%) | 1/1 · 0/1 · 0/1 · −22.3% |
| INFRABEES | none | 42 (19%) | 6/8 · 2/8 · 5/8 · −10.6% |
| ITBEES | none | 20 (5%) | 0/1 · 1/1 · 1/1 · −18.1% |
| JUNIORBEES | ADX | 39 (18%) → 19 (11%) | 5/7 · 3/7 · 4/7 · −14.8% |
| MAFANG | none | 17 (6%) | 1/1 · 0/1 · 0/1 · −14.7% |
| MAKEINDIA | none | 13 (15%) | 1/2 · 1/2 · 2/2 · −12.8% |
| METALIETF | none | 5 (0%) | no bad trades |
| MID150BEES | ADX | 22 (27%) → 10 (10%) | 5/6 · 2/6 · 4/6 · −18.1% |
| MODEFENCE | none | 7 (29%) | 1/2 · 0/2 · 1/2 · −12.9% |
| MOLOWVOL | ADX | 17 (29%) → 4 (25%) | 4/5 · 2/5 · 3/5 · −4.4% |
| MOMOMENTUM | ADX | 18 (28%) → 9 (0%) | 5/5 · 0/5 · 3/5 · −13.4% |
| MONIFTY500 | ADX | 11 (45%) → 7 (29%) | 3/5 · 0/5 · 4/5 · −14.5% |
| NIFTYBEES | ADX | 35 (17%) → 17 (24%) | 2/6 · 2/6 · 4/6 · −11.3% |
| NIFTYQLITY | ADX | 14 (21%) → 8 (12%) | 2/3 · 1/3 · 1/3 · −14.1% |
| NV20BEES | ADX | 37 (27%) → 22 (14%) | 7/10 · 3/10 · 5/10 · −17.6% |
| PHARMABEES | none | 22 (5%) | 0/1 · 0/1 · 0/1 · −12.8% |
| PSUBNKBEES | Nifty 50-day | 38 (16%) → 30 (17%) | 4/6 · 1/6 · 3/6 · −18.7% |
| PVTBANIETF | Nifty 50-day | 35 (14%) → 25 (4%) | 2/5 · 4/5 · 1/5 · −13.9% |
| QUAL30IETF | ADX | 9 (33%) → 4 (50%) | 1/3 · 0/3 · 2/3 · −15.7% |
| SBIGOLD | ADX | 33 (21%) → 17 (18%) | 4/7 · 2/7 · 3/7 · −5.3% |
| SENSEXIETF | ADX | 26 (27%) → 13 (15%) | 5/7 · 3/7 · 6/7 · −14.2% |
| SILVERBEES | ADX | 21 (29%) → 6 (33%) | 4/6 · 2/6 · 2/6 · −8.5% |

Across all 34 ETFs, 804 closed signals with 21% bad became 564 with 15% bad.

### Pool simulation with the conditions (₹10 lakh, 5 slots, hold until the target)

| Run | Target | Off: CAGR · worst drawdown | On: CAGR · worst drawdown |
|---|---|---|---|
| Page default (14 ETFs excluded) | +5% | 22.1% · −18.2% | 22.0% · −20.6% |
| | +3% | 17.2% · −16.9% | 16.3% · −17.5% |
| | +1% | 8.4% · −20.1% | 7.4% · −20.6% |
| Every ★ ETF | +5% | 20.1% · −30.4% | 24.0% · −21.2% |
| | +3% | 18.5% · −23.0% | 17.6% · −19.2% |
| | +1% | 10.6% · −25.7% | 9.7% · −21.8% |

Fewer bad trades does not always mean a bigger pool. With 5 slots, most signals are skipped anyway because every slot is busy, so removing a slow trade only helps when it would have taken a slot. Removing a fast winner always costs money. The own-trend condition for the other sectors (own 50-day SMA higher than 10 days ago) removed bad trades (17% → 10% bad in that group) but cut the page-default +5% CAGR to 18.9%, so it is not used.

### Open items

- [ ] Watch the conditions on new data: they were found on the same history they were tested on.
- [ ] Per-ETF exceptions where the group condition made it worse: NIFTYBEES, HDFCBSE500, QUAL30IETF, SILVERBEES (ADX) and PSUBNKBEES (Nifty 50-day). Too few signals each to set a rule per ETF yet.
- [ ] FMCGIETF, CPSEETF and CONSUMBEES still have many slow trades (bounces in a falling 50-day average). Try a condition that removes fewer winners, e.g. only when the ETF is also below its 200-day SMA.
- [ ] Decide whether to add the conditions to the ★ Starred ETFs · Smart page.
- [ ] Try them on the Signal research pages (`web/src/research/`) against the other trend-end filters.

## Bank ETF trades: only while Nifty is above its 50-day SMA

**Rule:** take an EMA 9/26 + RSI buy signal on a banking ETF (sector Banking, Banking – PSU or Banking – Private) only when NIFTYBEES closes **above its 50-day simple moving average (SMA)** on the signal day.

**Why:** the BANKBEES signals that took months to reach +4% / +5% (Dec 2022, Nov 2024, Jan–Feb 2026, Aug–Sep 2026) mostly fired while Nifty was below its 50-day average. A bank ETF crossing up while the wider market is weak tends to be a short bounce: the price fell 7–17% before it recovered. The market-regime filter (Nifty above its 200-day average) does not catch these because the 200-day average moves too slowly.

**Status:**
- [x] Optional entry filter "Banking ETFs: NIFTYBEES > 50-day avg" in "Entry filters compared" on every group strategy's Results tab (`Filters.bankMarket`, `MARKET_SHORT_DAYS` in `web/src/etf/strategy/poolEngine.ts`).
- [x] Applied by default on the ★ Starred ETFs · EMA cross page as part of the sector entry conditions.

## Other ETFs: only while their underlying is above its 50-day SMA

**Rule tested:** take a signal on a non-banking ETF only when its **underlying index or asset** closes above its own 50-day SMA on the signal day (banking ETFs keep the Nifty 50-day rule above). There is no index price file in the repo, so the underlying is read from the ETF's own end-of-day **NAV**, which follows the index or metal price without the exchange premium or discount: NIFTYBEES is measured on Nifty 50, GOLDBEES on gold, ITBEES on Nifty IT.

**Where:** the "Other ETFs: underlying > 50-day avg" chip in "Entry filters compared" on every group strategy's Results tab (`Filters.underlying`, `UNDERLYING_DAYS`, `navSma` in `web/src/etf/strategy/poolEngine.ts`). Not added to the page's default sector conditions.

**Result (one-off study, data up to 2026-12-16, 34 ★ ETFs, slow = more than 60 trading days to +5% or never):**

| Non-banking signals | Signals | Slow | Median worst fall before +5% |
|---|---|---|---|
| Underlying above its 50-day SMA (kept) | 655 | 124 of 644 closed (19%) | −2.8% |
| Underlying at or below it (dropped) | 123 | 29 of 121 closed (24%) | −4.1% |

Only about one non-banking signal in six is dropped: an EMA 9/26 cross up with RSI above 50 mostly fires once the price is already back above its 50-day average. The dropped ones are only a little worse (24% slow against 19%), and for every slow trade removed about three fast winners go with it.

Pool (₹10 lakh, 5 slots, hold until the target, page default exclusions), no filter against "Others: underlying 50-day":

| Sector conditions | +5% CAGR · worst drawdown | +3% | +1% |
|---|---|---|---|
| Off | 24.5% · −21.5% → 21.2% · −27.6% | 20.3% · −16.0% → 17.4% · −23.6% | 10.2% · −19.7% → 9.0% · −17.3% |
| On | 24.1% · −19.2% → 21.5% · −17.1% | 18.9% · −16.0% → 17.0% · −15.6% | 8.8% · −20.3% → 7.5% · −16.4% |

The filter lowers CAGR at every target. With the sector conditions on, it also trims the worst drawdown a little; with them off, it makes the +5% and +3% drawdowns deeper. So it is left as an optional filter, not a default.

- [ ] Per-ETF it helps where most dropped signals were slow (HDFCBSE500 4 of 5, MOLOWVOL 3 of 3, SENSEXIETF 3 of 6) and hurts where they were fast (DIVOPPBEES 0 of 6, GOLDBEES 1 of 9, NV20BEES 1 of 9). Too few signals per ETF to set a per-ETF rule yet.

## Other ideas from the BANKBEES analysis

- [ ] Lower target (+3% / +4%) for low-volatility ETFs like BANKBEES.
- [ ] Early exit: sell if +2% is not reached within 10 trading days.
- [ ] Ignore a repeat signal on the same ETF within ~15 days while the earlier one is still open.
