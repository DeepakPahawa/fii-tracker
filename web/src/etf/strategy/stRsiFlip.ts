// EMA cross strategy: daily EMA 9 crosses above EMA 26 while daily RSI (14) is above 50.
// Then measure how many trading days the price takes to reach +2% / +3% / +4% / +5% above the signal-day close.
import type { HRow } from '../analysis/history';
import { RSI_PERIOD, rsiSeries } from './momentum';

/** Highest target first: every screen lists targets from +5% down to +1%. */
export const TARGETS = [5, 4, 3, 2, 1] as const;
export type Target = (typeof TARGETS)[number];

/** First day after the signal whose high reached entry × (1 + target%). */
export interface Reach {
  date: string;
  tradingDays: number;
  calendarDays: number;
}

export interface FlipSignal {
  date: string;
  price: number;
  rsi: number;
  ema9: number;
  ema26: number;
  /** null = not reached before the data ends. */
  reach: Record<Target, Reach | null>;
  /** Close-to-close return 10 trading days after the signal, %; null near the end of the data. */
  fwd10: number | null;
}

export interface FlipSummary {
  target: Target;
  count: number; // all signals
  hit: number;
  hitRate: number;
  avgDays: number; // trading days, among those that hit
  medianDays: number;
  fastest: number;
  slowest: number;
}

export interface FlipOutcome {
  signals: FlipSignal[];
  summary: FlipSummary[];
}

export const RSI_MIN = 50;
export const EMA_FAST = 9;
export const EMA_SLOW = 26;

/** EMA seeded with the SMA of the first `period` closes (TradingView's ta.ema). Null before that. */
export function ema(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  if (rows.length < period) return out;
  const k = 2 / (period + 1);
  let e = rows.slice(0, period).reduce((s, r) => s + r.c, 0) / period;
  out[period - 1] = e;
  for (let i = period; i < rows.length; i++) {
    e = rows[i].c * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

/** The entry's inputs: EMA fast crosses above EMA slow while RSI (rsiPeriod) is above rsiMin. */
export interface FlipSettings {
  fast: number;
  slow: number;
  rsiPeriod: number;
  rsiMin: number;
}
export const DEFAULT_SETTINGS: FlipSettings = { fast: EMA_FAST, slow: EMA_SLOW, rsiPeriod: RSI_PERIOD, rsiMin: RSI_MIN };

/** Signals for `settings` (9/26, RSI 14 above 50 by default). `ema9` / `ema26` hold the fast / slow EMA of the settings. */
export function runStRsiFlip(rows: HRow[], settings: FlipSettings = DEFAULT_SETTINGS): FlipOutcome {
  const fast = ema(rows, settings.fast);
  const slow = ema(rows, settings.slow);
  const rs = rsiSeries(rows, settings.rsiPeriod);
  const signals: FlipSignal[] = [];
  for (let i = 1; i < rows.length; i++) {
    const f = fast[i];
    const sl = slow[i];
    const pf = fast[i - 1];
    const ps = slow[i - 1];
    const rsi = rs[i];
    if (f == null || sl == null || pf == null || ps == null || rsi == null) continue;
    if (!(pf <= ps && f > sl && rsi > settings.rsiMin)) continue;
    const price = rows[i].c;
    signals.push({ date: rows[i].d, price, rsi, ema9: f, ema26: sl, reach: reachFrom(rows, i), fwd10: fwd10(rows, i) });
  }
  return { signals, summary: summarize(signals) };
}

/** For each target, the first day after `i` whose daily high reaches the signal close × (1 + target%). */
export function reachFrom(rows: HRow[], i: number): Record<Target, Reach | null> {
  const price = rows[i].c;
  const reach = {} as Record<Target, Reach | null>;
  for (const t of TARGETS) {
    const goal = price * (1 + t / 100);
    let hit: Reach | null = null;
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].h >= goal) {
        hit = { date: rows[j].d, tradingDays: j - i, calendarDays: Math.round((rows[j].t - rows[i].t) / 864e5) };
        break;
      }
    }
    reach[t] = hit;
  }
  return reach;
}

/** Close-to-close return 10 trading days after `i`, %; null near the end of the data. */
export const fwd10 = (rows: HRow[], i: number): number | null => (i + 10 < rows.length ? (rows[i + 10].c / rows[i].c - 1) * 100 : null);

/** Hit count, hit rate and days to each target over a list of signals. */
export function summarize(signals: FlipSignal[]): FlipSummary[] {
  return TARGETS.map((target): FlipSummary => {
    const d = signals.map((s) => s.reach[target]?.tradingDays).filter((x): x is number => x != null).sort((x, y) => x - y);
    const n = d.length;
    return {
      target,
      count: signals.length,
      hit: n,
      hitRate: signals.length ? (n / signals.length) * 100 : 0,
      avgDays: n ? d.reduce((x, y) => x + y, 0) / n : 0,
      medianDays: n ? (n % 2 ? d[(n - 1) / 2] : (d[n / 2 - 1] + d[n / 2]) / 2) : 0,
      fastest: n ? d[0] : 0,
      slowest: n ? d[n - 1] : 0,
    };
  });
}
