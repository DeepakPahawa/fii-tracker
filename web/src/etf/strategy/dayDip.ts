// ★ Starred ETFs · 1% dip, +7% target: buy an ETF near the close (after 3:15 PM, so the signal-day close) on a day it is down
// 1% or more, when its 30-day change is −2.5% or lower and the day's volume is above 5,00,000 units. The Results tab adds the
// portfolio rules: one buy a day (the deepest one-day fall first) and never two open trades in one category.
import type { HRow } from '../analysis/history';
import { rsiSeries } from './momentum';
import { ema, fwd10, type FlipSignal, type Reach } from './stRsiFlip';
import { dipReach } from './dipTrend';
import type { Sig } from './poolEngine';

/** The one-day change must be at or below −DAY_FALL %. */
export const DAY_FALL = 1;
/** The change over MONTH_DAYS calendar days must be at or below MONTH_MAX %. */
export const MONTH_DAYS = 30;
export const MONTH_MAX = -2.5;
/** The signal-day volume (units traded) must be above VOL_UNITS. */
export const VOL_UNITS = 500_000;
/** The buy time the close stands in for. */
export const BUY_TIME = '3:15 PM';
/** Equal slots the pool opens with (20% each); a trade uses one free slot. */
export const SLOTS = 5;
/** Buys a day in the pool. */
export const PER_DAY = 1;
/** Sell targets, highest first; the lowest is the 7% floor of the rules. */
export const DAY_DIP_TARGETS = [10, 9, 8, 7] as const;

export interface DayDipSignal extends FlipSignal {
  reach: Record<number, Reach | null>;
  /** Close ÷ previous close − 1, %. */
  day: number;
  /** Close ÷ the close MONTH_DAYS calendar days earlier (last bar on or before) − 1, %. */
  month: number;
  /** Units traded on the signal day. */
  vol: number;
}

const DAY_MS = 864e5;

/** Every day that passes the three per-ETF buy rules. */
export function runDayDip(rows: HRow[]): { signals: DayDipSignal[] } {
  const fast = ema(rows, 9);
  const slow = ema(rows, 26);
  const rs = rsiSeries(rows);
  const signals: DayDipSignal[] = [];
  let k = 0; // last bar on or before MONTH_DAYS before bar i
  for (let i = 1; i < rows.length; i++) {
    const from = rows[i].t - MONTH_DAYS * DAY_MS;
    if (rows[0].t > from) continue;
    while (k + 1 < i && rows[k + 1].t <= from) k++;
    const c = rows[i].c;
    const day = (c / rows[i - 1].c - 1) * 100;
    const month = (c / rows[k].c - 1) * 100;
    const vol = rows[i].v;
    if (!(day <= -DAY_FALL && month <= MONTH_MAX && vol > VOL_UNITS)) continue;
    signals.push({ date: rows[i].d, price: c, rsi: rs[i] ?? NaN, ema9: fast[i] ?? NaN, ema26: slow[i] ?? NaN, day, month, vol, reach: dipReach(rows, i, DAY_DIP_TARGETS), fwd10: fwd10(rows, i) });
  }
  return { signals };
}

/** Pool order on a day: the deepest one-day fall first. */
export const dayFall = (s: Sig) => s.rows[s.i].c / s.rows[s.i - 1].c - 1;
