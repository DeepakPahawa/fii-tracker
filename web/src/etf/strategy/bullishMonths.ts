// Bullish months: a calendar month in which an ETF closed green (last close above the last close of the
// month before) in at least BULLISH_RATE% of the years it has data for. Strategies can trade only signals
// that fall in one of that ETF's bullish months.
import { MIN_YEARS, MONTH_NAMES, RISING_UP_RATE, monthBars, type MonthBar } from './characterEngine';
import type { Sig, SymbolData } from './poolEngine';

/** Share of years green, in %, from which a month counts as bullish for an ETF. */
export const BULLISH_RATE = RISING_UP_RATE;
/** Fewest years of a month before it can count as bullish. */
export const BULLISH_MIN_YEARS = MIN_YEARS;

export interface MonthTally {
  /** Years the month closed green. */
  up: number;
  /** Years with data for the month. */
  n: number;
}

export const isBullish = (t: MonthTally) => t.n >= BULLISH_MIN_YEARS && (t.up / t.n) * 100 >= BULLISH_RATE;

/** Green / total years for each calendar month (index 0–11), counting only bars that pass `keep`. */
export function tallyMonths(bars: MonthBar[], keep: (b: MonthBar) => boolean = () => true): MonthTally[] {
  const t = MONTH_NAMES.map(() => ({ up: 0, n: 0 }));
  for (const b of bars) {
    if (!keep(b)) continue;
    t[b.month].n++;
    if (b.ret > 0) t[b.month].up++;
  }
  return t;
}

/** Bullish months (0–11) for each ETF, over its whole history. */
export function bullishMap(bars: Map<string, MonthBar[]>): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const [symbol, b] of bars) {
    const t = tallyMonths(b);
    out.set(symbol, new Set(t.flatMap((x, m) => (isBullish(x) ? [m] : []))));
  }
  return out;
}

export type MonthMode = 'all' | 'bullish' | 'bullishThen';

export const MONTH_MODES: { id: MonthMode; label: string }[] = [
  { id: 'all', label: 'All months' },
  { id: 'bullish', label: 'Bullish months only' },
  { id: 'bullishThen', label: 'Bullish months, known at the time' },
];

/** One line describing the month filter, for a strategy's rules list. */
export const monthModeRule = (mode: MonthMode) =>
  mode === 'all'
    ? 'Every month is traded.'
    : mode === 'bullish'
      ? `Only signals in one of the ETF's bullish months are traded: a calendar month it closed green in ${BULLISH_RATE}% of its years or more (at least ${BULLISH_MIN_YEARS} years), counted over its whole history, so later years decide which earlier trades are kept.`
      : `Only signals in one of the ETF's bullish months are traded, counted only from the years before the signal's year: green in ${BULLISH_RATE}% of those years or more, with at least ${BULLISH_MIN_YEARS} of them.`;

/** Month bars of every symbol, for the month filter. */
export const barsOf = (data: SymbolData[]) => new Map(data.map((d) => [d.symbol, monthBars(d.rows)]));

/** Keeps the signals whose month passes the mode. */
export function keepByMonth<T extends Pick<Sig, 'symbol' | 'date'>>(sigs: T[], bars: Map<string, MonthBar[]>, mode: MonthMode): T[] {
  if (mode === 'all') return sigs;
  if (mode === 'bullish') {
    const map = bullishMap(bars);
    return sigs.filter((s) => map.get(s.symbol)?.has(Number(s.date.slice(5, 7)) - 1) ?? false);
  }
  const memo = new Map<string, boolean>();
  return sigs.filter((s) => {
    const year = Number(s.date.slice(0, 4));
    const month = Number(s.date.slice(5, 7)) - 1;
    const k = `${s.symbol}|${year}|${month}`;
    let ok = memo.get(k);
    if (ok === undefined) {
      const b = bars.get(s.symbol) ?? [];
      ok = isBullish(tallyMonths(b, (x) => x.year < year)[month]);
      memo.set(k, ok);
    }
    return ok;
  });
}
