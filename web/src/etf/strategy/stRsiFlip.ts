// Supertrend flip strategy: daily Supertrend turns Bearish -> Bullish while daily RSI is above 50.
// Then compare the close 5 / 10 / 20 trading days later with the close on the signal day.
import type { HRow } from '../analysis/history';
import { rsiSeries, supertrend } from './momentum';

export const HORIZONS = [5, 10, 20] as const;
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
  stLine: number;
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

export const RSI_MIN = 50;

export function runStRsiFlip(rows: HRow[]): FlipOutcome {
  const st = supertrend(rows);
  const rs = rsiSeries(rows);
  const signals: FlipSignal[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cur = st[i];
    const prev = st[i - 1];
    const rsi = rs[i];
    if (!cur || !prev || rsi == null) continue;
    if (!(cur.bull && !prev.bull && rsi > RSI_MIN)) continue;
    const price = rows[i].c;
    const after = {} as Record<Horizon, After | null>;
    for (const h of HORIZONS) {
      const r = rows[i + h];
      after[h] = r ? { date: r.d, price: r.c, diff: r.c - price, pct: ((r.c - price) / price) * 100 } : null;
    }
    signals.push({ date: rows[i].d, price, rsi, stLine: cur.value, after });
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
