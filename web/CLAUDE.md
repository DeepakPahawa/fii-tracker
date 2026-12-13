# web/: strategy page rules

These rules cover the React site in `web/`. Repo-wide rules are in the root `CLAUDE.md`.

## Rule: every group strategy copies the ★ Starred ETFs · EMA Cross layout

Any new strategy that runs on a **group** of instruments (stocks, indices or ETFs, e.g. "Nifty 50 stocks", "sector indices", "★ ETFs") must have the same structure, tabs, tables and data shapes as the reference:

- Signals tab: `web/src/etf/strategy/StarredFlip.tsx`
- Results tab: `web/src/etf/strategy/PoolSim.tsx` (engine: `poolEngine.ts`)
- Signal engine: `web/src/etf/strategy/stRsiFlip.ts`
- An example of reusing the Results tab with another data source: `EmaRsiPage.tsx` (`<PoolSim source={…} />`)

Only the entry signal, the instrument list and the data source change. Everything below stays identical: same column names and order, same section order, same wording style, same styling classes. If a strategy truly can't fill a column, show `–` in it; don't drop the column.

### 1. Header
A card with the title `<Group> · <Strategy name>` and a sentence giving the exact entry rule, the entry price (signal-day close) and the targets measured.

### 2. Two tabs: `Signals` | `Results`
A pill toggle (`role="group"`), opening on **Signals**. Results is mounted the first time it is opened, and both tabs stay mounted after that so switching keeps the loaded data and selections.

### 3. Signals tab
1. **Instrument picker**: "All N <group>" plus one option per symbol, then the text `{signals} signals on {dates} dates` and any symbols that failed to load.
2. **Target summary cards**, one per target: `+X% target`, `hit/total reached (rate%)`, `avg Nd · median Nd`, `min Nd · max Nd`.
3. The note: “not reached” means the daily high never got that far before the data ends.
4. **Days to target by <instrument>**: one row per symbol over all its signals: symbol · `Sector` · `Signals`, then for every target a `+X%` group of `Hit` (`hit/total (rate%)`) · `Min` · `Avg` · `Max` trading days (over signals that reached it, `–` if none). Sortable by any of those columns; clicking a symbol filters the signal table to it.
5. **Signal table**, one row per (date, symbol): `Signal date ↓/↑` (sortable) · symbol · `Sector` · `Close` · indicator column(s) (e.g. `RSI`) · `Days to +X%` for every target, shown as `Nd (M cal)` or `not reached`. Put a heavier border between date groups.

### 4. Targets: +1% to +5%
The target set is exactly +1% to +5% for both the Signals summary cards and the "Days to" columns, and for the Results target picker. A target counts as hit on the first day after the signal whose **daily high** reaches entry × (1 + X%).
The list is `TARGETS` in `stRsiFlip.ts`. Import it; don't retype the numbers.

## Rule: every strategy sizes trades with equal slots

Every strategy that simulates money (pool, fund or capital), now and in future, uses **slot sizing** and nothing else:

- The starting pool is split into N equal slots: 50% = 2 slots, 33.3% = 3, 25% = 4, 20% = 5, 10% = 10. The default is `DEFAULT_SLOTS` (5 × 20%); the picker is `SlotPicker` with `SLOT_CHOICES` (both from `poolEngine.ts`).
- A trade takes **one free slot's whole money**. At most N trades are open at once; a signal that comes while every slot is in a trade is **skipped** (logged in the ledger with the reason). The next trade is taken only when a trade sells and frees its slot.
- When a trade sells, the proceeds go back to **that same slot, profit or loss included** (each slot compounds on its own). Slot money is never pooled and re-split.
- Never size by % of the pool, by splitting the free cash across the day's signals, or by a "max per trade %": those give uneven sizes (e.g. 37.9%, 31.4%) and are not allowed.
- Group strategies get this from `simulate(sigs, rule, capital, target, slots, classes?, pick?)`. A strategy with its own engine (BTST, ETF character) implements the same slots. Tiers or classes (Smart page) each own a number of the slots (`ClassSizing.slots`), and a signal can only use a free slot of its own class.

## Rule: pool value is always a line chart, by year and by month

Every chart of pool value is a **line**, never bars: one line of the pool at every year end and one line chart of the pool at every month end (`SimResult.months`, `MonthRow { month, end }` from `poolEngine.ts`). This covers every strategy's Results tab and any new chart of pool or capital over time. Don't add a bar chart for pool value.

## Rule: targets are always shown highest first

On every screen, targets are listed in descending order: **+5%, +4%, +3%, +2%, +1%**. This covers summary cards, table column groups, "Days to" columns, target pickers, chips and any sentence that names the targets. The same applies to other target sets (momentum `+20%, +15%, +10%`; volume page `+4%, +3%, +2%`). The `TARGETS` arrays are stored in that order (`[5, 4, 3, 2, 1]`), so mapping over them gives the right order; never re-sort them ascending and never write a new target list in ascending order.

### 5. Results tab (pool simulation), in this order
1. A rules list, `Starting pool ₹` (default ₹10,00,000), `SlotPicker` (equal slots, see the slot sizing rule), the profit-target picker, and Exclude/Include chips for the instruments.
2. **Exit rules compared**: rows from `rulesFor(target)` (hold until hit, hold skipping never-hit trades, target or day 15, target or −2% stop, indicator-exit, target or indicator-exit). Columns: Exit rule · Final pool · Total gain · CAGR · Worst drawdown · Trades · At target · Other exits · Still open · Skipped · Avg / max days held. Clicking a row selects it.
3. **Entry filters compared**: filter chips (market regime, own trend, ADX, volume), "Same period for every row", and the `FILTER_COMBOS` table. Columns: Filters on top of <signal> · Signals passing · Final pool · CAGR · Worst drawdown · Trades · At target · Other exits · Still open · Skipped · Avg / max days held.
4. **Selected-rule card** with its stat tiles.
5. **<Instruments> traded**: Symbol · Sector · Trades taken · Closed at target · Other exits · Still open · Signals skipped · Money invested (total) · Avg days held · Profit / loss.
6. **Exit conditions**: Exit · Condition · Trades · Avg days held · Avg return · Profit / loss.
7. **Year-end pool and growth**: the yearly chart (end-of-year pool as a line and a CAGR-so-far line; no Growth line, growth stays in the table), the **Month-end pool** line chart (pool at every month end, open trades at cost, dashed line at the starting pool), then the table: Year · Signals · Trades taken · Skipped · Closed at target · Other exits · Start of year · End of year · Profit / loss · Growth · CAGR so far.
8. **Month-by-month income** with a Year filter, newest month first: Month · Trades sold · Closed at target · Start of month · End of month · Profit / loss · Growth, with a line above it counting months with a profit / a loss / nothing sold and the total and average a month (all from `SimResult.months` and the trades).
9. **Trade ledger** with a Buy-year filter: # · Buy date ↓/↑ · Symbol · Buy price · Pool before · Invested · % of pool · Sell date · Days held · Return · Sell value · Profit / loss · Exit condition. Exit condition is always the last column. There is no Outcome column: each row is coloured by its outcome instead, **green** when the target was hit, **yellow** when the signal was skipped, **red** when the target was not reached (any other exit, or still open). The colour key sits above the table, outside it, never as a column or row inside it. A skipped row still fills Invested to Profit / loss in **yellow text** with the trade as if taken (`Trade.ifTaken`: pool before ÷ slots, same exit rule, not counted in any total), its Exit condition adds "if taken: …", and a line above the table sums the skipped signals as if taken.

### 6. Data structures (reuse them, don't redefine them)
- Per-symbol input: `SymbolData { symbol, rows: HRow[] }`, loaded through a `PoolSource { symbols, load(symbol), excluded? }`.
- Signal engine output: `{ signals: FlipSignal[], summary: FlipSummary[] }`. A signal is `{ date, price, <indicators>, reach: Record<Target, Reach | null>, fwd10 }`, and `Reach` is `{ date, tradingDays, calendarDays }`.
- Pool engine: `Sig`, `Filters`, `Trade`, `Outcome`, `YearRow`, `SimResult` and `simulate(sigs, rule, capital, target, slots)` from `poolEngine.ts`. To add a new signal, make `collectSignals` (or a sibling of it) produce `Sig[]` from the new engine. Don't fork the simulator.
- Class slots (★ Starred ETFs · Smart): `simulate(…, slots, classes?: ClassSizing)`. ETFs are graded in `smartClass.ts` by max trading days to +5% (First ≤ 100, Second 101–200, Third 201+ or never). Each class owns its own number of the pool's equal slots (default `DEFAULT_CLASS_SLOTS`, First 3 · Second 2 · Third 1); a signal can only take a free slot of its own class. Reuse this for any class- or tier-sized strategy.
- Simulation rules stay the same: buy at the signal-day close; trades are sized with equal slots (see the slot sizing rule) and a sale returns to its own slot; no brokerage, tax or slippage; open trades are valued at cost.

### 7. Navigation
Every page is a route in `web/src/shell/routes.ts`, shown in the sidebar under its group: Markets, ETF strategies, BTST strategies, Momentum strategies or Signal research. A new strategy adds one entry there, with `name`, a `scope` line (what it runs on), `title` and `blurb`. Pages don't draw their own page title or links to other pages: the shell does that.
