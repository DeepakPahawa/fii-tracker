// Multi-timeframe + volume version of the EMA cross: the daily EMA 9 / 26 cross with RSI(14) above 50, taken only when
// all three (mode 'all') or any two (mode 'two') of these hold:
//  1. daily trend: the close is above its 50-day average,
//  2. weekly timeframe: the weekly EMA 9 is still at or below the weekly EMA 26 (the weekly trend is only starting to turn),
//  3. volume history: OBV rose over the last 20 trading days (more volume on up days than on down days).
// How well the filters work on the current data is worked out live in mtfStats.ts; no result is typed in here.
import type { HRow } from '../analysis/history';
import { rsiSeries } from './momentum';
import { EMA_FAST, EMA_SLOW, RSI_MIN, ema, fwd10, reachFrom, summarize, type FlipSignal, type FlipSummary } from './stRsiFlip';

export const SMA_DAYS = 50;
export const OBV_DAYS = 20;
/** Days of volume the OBV change is measured in (its 50-day average), so the number reads the same on every ETF. */
export const OBV_NORM_DAYS = 50;

/** 'all': every filter must hold. 'two': any two of the three. */
export type MtfMode = 'all' | 'two';

export interface MtfSignal extends FlipSignal {
  /** Null when there is not enough history; the filter then counts as not met. */
  sma50: number | null;
  /** Weekly EMA 9 / 26 as of the signal day (the current week counts with the signal-day close). */
  wEma9: number | null;
  wEma26: number | null;
  /** Net OBV change over the last 20 days, in days of average (50-day) volume. Above 0 = accumulation. */
  obv20: number | null;
  /** Which of the three filters held on the signal day. */
  met: { above50: boolean; weeklyTurn: boolean; obv: boolean };
}

export interface MtfOutcome {
  signals: MtfSignal[];
  summary: FlipSummary[];
}

/** Monday of the week a date falls in. */
const weekOf = (d: string) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  const wd = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - wd * 864e5).toISOString().slice(0, 10);
};

/**
 * Weekly EMA as it stood on every day: completed weeks plus the current week closing at that day's close, so nothing
 * from later in the week leaks in. Seeded with the SMA of the first `period` weekly closes, like `ema`. Null before that.
 */
export function weeklyEma(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  const k = 2 / (period + 1);
  const closes: number[] = []; // completed weeks
  let prev: number | null = null; // EMA at the last completed week
  let week = '';
  let cur = NaN; // the current week's close so far
  for (let i = 0; i < rows.length; i++) {
    const w = weekOf(rows[i].d);
    if (w !== week) {
      if (week) {
        closes.push(cur);
        if (prev != null) prev = cur * k + prev * (1 - k);
        else if (closes.length === period) prev = closes.reduce((a, b) => a + b, 0) / period;
      }
      week = w;
    }
    cur = rows[i].c;
    if (prev != null) out[i] = cur * k + prev * (1 - k);
    else if (closes.length === period - 1) out[i] = (closes.reduce((a, b) => a + b, 0) + cur) / period;
  }
  return out;
}

function sma(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    sum += rows[i].c;
    if (i >= period) sum -= rows[i - period].c;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Engines for the pool simulation, one per mode, so their identity is stable. */
export const mtfEngine: Record<MtfMode, (rows: HRow[]) => MtfOutcome> = {
  all: (rows) => runMtfVolRsi(rows, 'all'),
  two: (rows) => runMtfVolRsi(rows, 'two'),
};

/** OBV change over the last OBV_DAYS days ÷ the average volume of the last OBV_NORM_DAYS days; null without volume. */
export function obvChange(rows: HRow[], i: number): number | null {
  if (i < OBV_NORM_DAYS) return null;
  let net = 0;
  for (let k = i - OBV_DAYS + 1; k <= i; k++) {
    const v = rows[k].v > 0 ? rows[k].v : 0;
    net += rows[k].c > rows[k - 1].c ? v : rows[k].c < rows[k - 1].c ? -v : 0;
  }
  let sum = 0;
  let n = 0;
  for (let k = i - OBV_NORM_DAYS + 1; k <= i; k++) if (rows[k].v > 0) { sum += rows[k].v; n++; }
  return n >= OBV_NORM_DAYS * 0.75 ? net / (sum / n) : null;
}

export function runMtfVolRsi(rows: HRow[], mode: MtfMode = 'all'): MtfOutcome {
  const signals = scanMtf(rows, mode === 'all' ? 3 : 2);
  return { signals, summary: summarize(signals) };
}

/** Every EMA cross + RSI signal with its three filter readings, kept when at least `need` filters hold (0 = all signals). */
export function scanMtf(rows: HRow[], need: 0 | 1 | 2 | 3): MtfSignal[] {
  const fast = ema(rows, EMA_FAST);
  const slow = ema(rows, EMA_SLOW);
  const rs = rsiSeries(rows);
  const s50 = sma(rows, SMA_DAYS);
  const w9 = weeklyEma(rows, EMA_FAST);
  const w26 = weeklyEma(rows, EMA_SLOW);
  const signals: MtfSignal[] = [];
  for (let i = 1; i < rows.length; i++) {
    const f = fast[i], sl = slow[i], pf = fast[i - 1], ps = slow[i - 1], rsi = rs[i];
    if (f == null || sl == null || pf == null || ps == null || rsi == null) continue;
    if (!(pf <= ps && f > sl && rsi > RSI_MIN)) continue;
    const m = s50[i], a = w9[i], b = w26[i];
    const obv20 = obvChange(rows, i);
    const met = { above50: m != null && rows[i].c > m, weeklyTurn: a != null && b != null && a <= b, obv: obv20 != null && obv20 > 0 };
    const count = +met.above50 + +met.weeklyTurn + +met.obv;
    if (count < need) continue;
    signals.push({ date: rows[i].d, price: rows[i].c, rsi, ema9: f, ema26: sl, sma50: m, wEma9: a, wEma26: b, obv20, met, reach: reachFrom(rows, i), fwd10: fwd10(rows, i) });
  }
  return signals;
}
