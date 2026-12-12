// Figures for the Multi-timeframe + volume note, worked out from the loaded data every time, never typed in:
// which signals of the plain EMA cross fall hardest, how many of them the filters drop, and the pool with and without them.
import type { HRow } from '../analysis/history';
import { runStRsiFlip } from './stRsiFlip';
import { mtfEngine, scanMtf, type MtfMode, type MtfSignal } from './mtfVolRsi';
import { DEFAULT_EXCLUDED, VOL_MIN, collectSignals, relVolume, simulate, type SignalEngine, type SymbolData } from './poolEngine';

/** A signal "fell hard" when its low went DEEP_FALL% below entry before it reached +DEEP_TARGET%. */
export const DEEP_FALL = 10;
export const DEEP_TARGET = 5;
/** A signal "dipped" when its low went DIP_FALL% below entry before it reached +DIP_TARGET%. */
export const DIP_FALL = 5;
export const DIP_TARGET = 3;
/** The data is also checked in two parts, before and from this date, to see whether the result holds in both. */
export const SPLIT_DATE = '2021-01-01';
/** Pool settings the note quotes: the Results tab's defaults (₹10 lakh, all cash split) at a +5% target. */
export const NOTE_CAPITAL = 1_000_000;
export const NOTE_TARGET = 5;

export type FilterKey = keyof MtfSignal['met'];
export const FILTER_KEYS: FilterKey[] = ['weeklyTurn', 'above50', 'obv'];

/** A count of signals and how many of them fell hard / dipped. */
export interface Tally {
  n: number;
  deep: number;
  dip: number;
}
export const rate = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

export interface PoolStats {
  /** "+5% target or EMA 9 < EMA 26". */
  targetEma: { cagr: number; maxDrawdown: number };
  /** "+5% target, hold until hit". */
  hold: { cagr: number; maxDrawdown: number };
}

export interface MtfStats {
  etfs: number;
  from: string;
  to: string;
  plain: Tally;
  filtered: Tally;
  /** Plain signals split by whether each filter held: falls are expected to be more common where it did not. */
  byFilter: Record<FilterKey, { held: Tally; failed: Tally }>;
  /** Plain signals whose own day traded at least VOL_MIN × the 20-day average volume. */
  highVolDay: Tally;
  /** Hard fallers among plain signals and how many the filters drop, before and from SPLIT_DATE. */
  halves: { before: { deep: number; dropped: number }; after: { deep: number; dropped: number } };
  pool: { plain: PoolStats; filtered: PoolStats };
}

/** Deepest fall below entry (as a positive %) from the day after the signal up to the day `target`% is reached (or the data ends). */
export function fallBefore(rows: HRow[], i: number, target: number): number {
  const entry = rows[i].c;
  const goal = entry * (1 + target / 100);
  let low = entry;
  for (let j = i + 1; j < rows.length; j++) {
    low = Math.min(low, rows[j].l);
    if (rows[j].h >= goal) break;
  }
  return (1 - low / entry) * 100;
}

const empty = (): Tally => ({ n: 0, deep: 0, dip: 0 });
const add = (t: Tally, deep: boolean, dip: boolean) => {
  t.n++;
  if (deep) t.deep++;
  if (dip) t.dip++;
};

function poolStats(data: SymbolData[], engine: SignalEngine): PoolStats {
  const sigs = collectSignals(data.filter((d) => !DEFAULT_EXCLUDED.includes(d.symbol)), data, engine);
  const pick = (r: ReturnType<typeof simulate>) => ({ cagr: r.cagr, maxDrawdown: r.maxDrawdown });
  return { targetEma: pick(simulate(sigs, 'targetEma', NOTE_CAPITAL, NOTE_TARGET)), hold: pick(simulate(sigs, 'hold', NOTE_CAPITAL, NOTE_TARGET)) };
}

/** Signal counts on every loaded ETF; pool figures with the default exclusions, as the Results tab opens. */
export function mtfStats(data: SymbolData[], mode: MtfMode): MtfStats {
  const need = mode === 'all' ? 3 : 2;
  const plain = empty();
  const filtered = empty();
  const highVolDay = empty();
  const byFilter = Object.fromEntries(FILTER_KEYS.map((k) => [k, { held: empty(), failed: empty() }])) as MtfStats['byFilter'];
  const halves = { before: { deep: 0, dropped: 0 }, after: { deep: 0, dropped: 0 } };
  for (const { rows } of data) {
    const at = new Map(rows.map((r, i) => [r.d, i]));
    // scanMtf with need 0 gives exactly the plain EMA cross signals, each with its filter readings.
    for (const s of scanMtf(rows, 0)) {
      const i = at.get(s.date)!;
      const deep = fallBefore(rows, i, DEEP_TARGET) >= DEEP_FALL;
      const dip = fallBefore(rows, i, DIP_TARGET) >= DIP_FALL;
      const kept = +s.met.above50 + +s.met.weeklyTurn + +s.met.obv >= need;
      add(plain, deep, dip);
      if (kept) add(filtered, deep, dip);
      for (const k of FILTER_KEYS) add(s.met[k] ? byFilter[k].held : byFilter[k].failed, deep, dip);
      const rv = relVolume(rows, i);
      if (rv != null && rv >= VOL_MIN) add(highVolDay, deep, dip);
      if (deep) {
        const h = s.date < SPLIT_DATE ? halves.before : halves.after;
        h.deep++;
        if (!kept) h.dropped++;
      }
    }
  }
  const dates = data.flatMap((d) => (d.rows.length ? [d.rows[0].d, d.rows[d.rows.length - 1].d] : [])).sort();
  return {
    etfs: data.length,
    from: dates[0] ?? '',
    to: dates[dates.length - 1] ?? '',
    plain,
    filtered,
    byFilter,
    highVolDay,
    halves,
    pool: { plain: poolStats(data, runStRsiFlip), filtered: poolStats(data, mtfEngine[mode]) },
  };
}
