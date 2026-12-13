// Column sets for the research tables: the variant's settings, then the same metrics on every page.
import { compact, pct } from '../etf/format';
import { DEEP_FALL, DEEP_TARGET, SPLIT_DATE } from '../etf/strategy/mtfStats';
import { DEFAULT_SLOTS, slotPct } from '../etf/strategy/poolEngine';
import type { Col } from './ResearchTable';
import { LOCK_DAYS, type Part, type Score } from './score';
import { describe } from './variant';

/** The two rankings: profit per month of money locked, and pool CAGR. Each sorts the tables and picks each page's starting point. */
export type Rank = 'perMonth' | 'cagr';
export const RANKS: { id: Rank; label: string }[] = [
  { id: 'perMonth', label: 'Profit per month locked' },
  { id: 'cagr', label: 'Pool CAGR' },
];
export const rankValue = (s: Score, r: Rank) => (r === 'perMonth' ? s.all.perMonth : s.all.cagr);

/** A variant needs this many signals to be picked as a starting point or listed by default (an input, not a result):
 * fewer signals let a strict filter keep a handful of lucky trades and look best. */
export const MIN_SIGNALS = 100;
export const DEFAULT_FILTERS = { signals: { min: String(MIN_SIGNALS) } };

/** How many settings a variant switches on: of two variants with the same trades, the simpler one is kept. */
const complexity = (s: Score) => s.v.filters.length + +(s.v.rsiD != null) + +(s.v.rsiW != null) + +(s.v.rsiM != null) + +s.v.rsiUp;

/** One row per set of trades: variants that take exactly the same trades are folded into the simplest of them. */
export function fold(scores: Score[]): Score[] {
  const m = new Map<string, Score>();
  for (const s of scores) {
    const o = m.get(s.same);
    if (!o || complexity(s) < complexity(o)) m.set(s.same, s);
  }
  return [...m.values()];
}

/** Variants that can be a starting point: enough signals and a figure for both parts of the data, best first by `rank`. */
export function ranked(scores: Score[] | null, rank: Rank): Score[] {
  const part = (s: Score) => (rank === 'perMonth' ? [s.before.perMonth, s.after.perMonth] : [s.before.cagr, s.after.cagr]);
  return fold(scores ?? []).filter((s) => s.all.signals >= MIN_SIGNALS && rankValue(s, rank) != null && part(s).every((x) => x != null)).sort((a, b) => rankValue(b, rank)! - rankValue(a, rank)!);
}

const p1 = (n: number | null) => (n == null ? '–' : `${n.toFixed(1)}%`);
const s1 = (n: number | null) => (n == null ? '–' : pct(n, 1));
const tone = (n: number | null) => (n == null ? 'text-slate-500' : n > 0 ? 'text-emerald-400' : n < 0 ? 'text-rose-400' : 'text-slate-400');
const num = (head: string, get: (s: Score) => number | null, fmt: (s: Score) => React.ReactNode, title?: string, group?: string, desc?: boolean): Col<Score> => ({ key: `${group ?? 'all'}:${head}`, head, title, group, kind: 'num', get, fmt, desc });

const before = `Before ${SPLIT_DATE.slice(0, 4)}`;
const after = `${SPLIT_DATE.slice(0, 4)} on`;

function partCols(group: string, pick: (s: Score) => Part): Col<Score>[] {
  return [
    num('Signals', (s) => pick(s).signals, (s) => pick(s).signals, undefined, group),
    num('Fell hard', (s) => pick(s).fellHard, (s) => p1(pick(s).fellHard), `% of signals that fell ${DEEP_FALL}% or more before +${DEEP_TARGET}%`, group, false),
    num('Per month locked', (s) => pick(s).perMonth, (s) => <span className={tone(pick(s).perMonth)}>{s1(pick(s).perMonth)}</span>, 'Sum of trade returns ÷ trading days held × 21', group),
    num('CAGR', (s) => pick(s).cagr, (s) => <span className={tone(pick(s).cagr)}>{s1(pick(s).cagr)}</span>, 'Pool CAGR over the period', group),
  ];
}

/** Metrics shown on every page, after the page's own setting columns. */
export const METRIC_COLS: Col<Score>[] = [
  { ...num('Signals', (s) => s.all.signals, (s) => s.all.signals, 'Signals on the traded ETFs'), key: 'signals' },
  num('Per year', (s) => s.perYear, (s) => s.perYear.toFixed(1), 'Signals per year of data'),
  num('Hit +5%', (s) => s.hit5, (s) => p1(s.hit5), '% of signals whose daily high reached +5% before the data ends'),
  num('Hit +3%', (s) => s.hit3, (s) => p1(s.hit3), '% of signals whose daily high reached +3% before the data ends'),
  num('Median days to +5%', (s) => s.med5, (s) => (s.med5 == null ? '–' : `${s.med5}d`), 'Trading days, over the signals that reached +5%', undefined, false),
  num('Fell hard', (s) => s.all.fellHard, (s) => p1(s.all.fellHard), `% of signals that fell ${DEEP_FALL}% or more before +${DEEP_TARGET}%: the trend ended under the trade`, undefined, false),
  num(`Locked > ${LOCK_DAYS}d`, (s) => s.locked, (s) => p1(s.locked), `% of trades held more than ${LOCK_DAYS} trading days (or still open after that long) under the exit`, undefined, false),
  num('Avg days held', (s) => s.avgDays, (s) => (s.avgDays == null ? '–' : `${s.avgDays.toFixed(1)}d`), 'Trading days from buy to sell (open trades: to the last day of data)', undefined, false),
  { ...num('Per month locked', (s) => s.all.perMonth, (s) => <span className={tone(s.all.perMonth)}>{s1(s.all.perMonth)}</span>, 'Profit per month of money locked: sum of trade returns ÷ trading days held × 21'), key: 'perMonth' },
  { ...num('Pool CAGR', (s) => s.all.cagr, (s) => <span className={tone(s.all.cagr)}>{s1(s.all.cagr)}</span>, `₹10 lakh pool in ${DEFAULT_SLOTS} equal slots of ${slotPct(DEFAULT_SLOTS)} (the Results tab’s default)`), key: 'cagr' },
  num('Worst drawdown', (s) => s.maxDrawdown, (s) => <span className="text-rose-400">{s1(s.maxDrawdown)}</span>, 'Worst fall of the pool from a peak, open trades at each day’s close'),
  num('CAGR ÷ drawdown', (s) => s.calmar, (s) => (s.calmar == null ? '–' : s.calmar.toFixed(2))),
  num('Final pool', (s) => s.final, (s) => `₹${compact(s.final)}`),
  num('Still open', (s) => s.open, (s) => s.open, 'Trades with no exit yet', undefined, false),
  ...partCols(before, (s) => s.before),
  ...partCols(after, (s) => s.after),
];

const text = (key: string, head: string, get: (s: Score) => string): Col<Score> => ({ key, head, kind: 'text', get });
const off = (n: number | null) => (n == null ? 'off' : `> ${n}`);

export const ENTRY_COLS: Col<Score>[] = [
  { key: 'fast', head: 'EMA fast', kind: 'num', get: (s) => s.v.fast, desc: false },
  { key: 'slow', head: 'EMA slow', kind: 'num', get: (s) => s.v.slow, desc: false },
];
export const RSI_COLS: Col<Score>[] = [
  { key: 'rsiLen', head: 'RSI length', kind: 'num', get: (s) => s.v.rsiLen, desc: false },
  { key: 'rsiD', head: 'Daily RSI', kind: 'num', get: (s) => s.v.rsiD, fmt: (s) => off(s.v.rsiD), desc: false },
  { key: 'rsiW', head: 'Weekly RSI', kind: 'num', get: (s) => s.v.rsiW, fmt: (s) => off(s.v.rsiW), desc: false },
  { key: 'rsiM', head: 'Monthly RSI', kind: 'num', get: (s) => s.v.rsiM, fmt: (s) => off(s.v.rsiM), desc: false },
  text('rsiUp', 'Daily RSI rising', (s) => (s.v.rsiUp ? 'yes' : 'no')),
];
export const FILTER_COLS: Col<Score>[] = [
  text('filters', 'Filters', (s) => describe(s.v).filters),
  { key: 'nFilters', head: 'Filters on', kind: 'num', get: (s) => s.v.filters.length, desc: false },
];
export const EXIT_COLS: Col<Score>[] = [
  text('exit', 'Exit', (s) => describe(s.v).exit),
  { key: 'target', head: 'Target', kind: 'num', get: (s) => s.v.target, fmt: (s) => `+${s.v.target}%` },
];
export const SUMMARY_COLS: Col<Score>[] = [
  text('entry', 'Entry', (s) => describe(s.v).entry),
  text('rsi', 'RSI', (s) => describe(s.v).rsi),
  text('filters', 'Filters', (s) => describe(s.v).filters),
  text('exit', 'Exit', (s) => describe(s.v).exit),
];
