// EMA cross strategy: daily EMA 9 crosses above EMA 26 while daily RSI (14) is above 60.
// Then compare the close 5 / 15 / 20 / 30 trading days later with the close on the signal day.
import type { HRow } from '../analysis/history';
import { rsiSeries } from './momentum';

export const HORIZONS = [5, 15, 20, 30] as const;
export type Horizon = (typeof HORIZONS)[number];

export interface After {
  date: string;
  price: number;
  diff: number; // ₹ per unit
  pct: number;
}

export interface FlipSignal {
  date: string;
  price: number;
  rsi: number;
  ema9: number;
  ema26: number;
  /** null when the data ends before that many trading days have passed. */
  after: Record<Horizon, After | null>;
}

export interface FlipSummary {
  horizon: Horizon;
  count: number; // signals with a result
  wins: number;
  winRate: number;
  avgPct: number;
  best: number;
  worst: number;
}

export interface FlipOutcome {
  signals: FlipSignal[];
  summary: FlipSummary[];
}

export const RSI_MIN = 60;
export const EMA_FAST = 9;
export const EMA_SLOW = 26;

/** EMA seeded with the SMA of the first `period` closes (TradingView's ta.ema). Null before that. */
function ema(rows: HRow[], period: number): (number | null)[] {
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

export function runStRsiFlip(rows: HRow[]): FlipOutcome {
  const fast = ema(rows, EMA_FAST);
  const slow = ema(rows, EMA_SLOW);
  const rs = rsiSeries(rows);
  const signals: FlipSignal[] = [];
  for (let i = 1; i < rows.length; i++) {
    const f = fast[i];
    const sl = slow[i];
    const pf = fast[i - 1];
    const ps = slow[i - 1];
    const rsi = rs[i];
    if (f == null || sl == null || pf == null || ps == null || rsi == null) continue;
    if (!(pf <= ps && f > sl && rsi > RSI_MIN)) continue;
    const price = rows[i].c;
    const after = {} as Record<Horizon, After | null>;
    for (const h of HORIZONS) {
      const r = rows[i + h];
      after[h] = r ? { date: r.d, price: r.c, diff: r.c - price, pct: ((r.c - price) / price) * 100 } : null;
    }
    signals.push({ date: rows[i].d, price, rsi, ema9: f, ema26: sl, after });
  }
  const summary = HORIZONS.map((horizon): FlipSummary => {
    const v = signals.map((s) => s.after[horizon]).filter((a): a is After => !!a);
    const wins = v.filter((a) => a.pct > 0).length;
    return {
      horizon,
      count: v.length,
      wins,
      winRate: v.length ? (wins / v.length) * 100 : 0,
      avgPct: v.length ? v.reduce((s, a) => s + a.pct, 0) / v.length : 0,
      best: v.length ? Math.max(...v.map((a) => a.pct)) : 0,
      worst: v.length ? Math.min(...v.map((a) => a.pct)) : 0,
    };
  });
  return { signals, summary };
}
