// ETF Momentum Strategy, step 1: profit / loss of every rolling 3-month quarter.
// A quarter is ANY three consecutive calendar months (Sep-Oct-Nov, Aug-Sep-Oct, ...), so there are 12 per year.
import type { HRow } from '../analysis/history';
import { volumeOscillator } from './volumeOsc';

export const TARGETS = [10, 15, 20] as const;
export type Target = (typeof TARGETS)[number];

/** Time for a buy at the quarter's exit close to reach a target. */
export interface Hit {
  date: string;
  tradingDays: number;
  calendarDays: number;
}

export const ST_PERIOD = 10;
export const ST_MULT = 3;
export const RSI_PERIOD = 14;

export interface SupertrendPoint {
  /** Supertrend line value. */
  value: number;
  /** true = price above the line (bullish), false = below (bearish). */
  bull: boolean;
}

/** End-of-day NAV on a date and how far the close sat from it (premium + / discount −). */
export interface NavPoint {
  nav: number;
  premiumPct: number;
}

export interface QuarterResult {
  label: string; // "Sep 2016 – Nov 2016"
  startMonth: string; // yyyy-mm
  endMonth: string;
  entryDate: string;
  entry: number;
  exitDate: string;
  exit: number;
  gain: number; // per unit, in ₹
  pct: number;
  /** The last month is still running, so the result is provisional. */
  inProgress: boolean;
  entryNav: NavPoint | null;
  exitNav: NavPoint | null;
  /** Daily Supertrend on the exit date (the quarter's last trading day); null during the indicator warm-up. */
  trend: SupertrendPoint | null;
  /** Daily RSI (14, Wilder) on the exit date; null during the warm-up. Bullish at 50 or above, bearish below. */
  rsi: number | null;
  /** Volume Oscillator (5/10, %) on the exit date; null during the warm-up or with no volume. */
  vo: number | null;
  /** Buying at this quarter's exit close: first day the daily high reached +10/15/20%, or null if not (yet) reached. */
  hits: Record<Target, Hit | null>;
}

export interface StrategyOutcome {
  quarters: QuarterResult[];
  wins: number;
  losses: number;
  winRate: number;
  avgPct: number;
  best: QuarterResult;
  worst: QuarterResult;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ym = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const monthLabel = (i: number) => `${MON[i % 12]} ${Math.floor(i / 12)}`;
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

/**
 * Entry = close of the last trading day before the quarter's first month (the close you'd buy at the
 * start of month 1). Exit = close of the last trading day of month 3. Gain = exit − entry.
 * Quarters with no earlier close (data starts mid-month) are skipped.
 */
export function runEtfMomentumStrategy(rows: HRow[]): StrategyOutcome | null {
  if (rows.length < 2) return null;
  // Last close of every month, in order.
  const lastOfMonth = new Map<number, HRow>();
  const lastIdx = new Map<number, number>();
  rows.forEach((r, i) => {
    lastOfMonth.set(monthIndex(r.d), r);
    lastIdx.set(monthIndex(r.d), i);
  });
  const firstMonth = monthIndex(rows[0].d);
  const lastMonth = monthIndex(rows[rows.length - 1].d);
  // The final month is provisional unless the data reaches its last calendar days.
  const lastDate = new Date(rows[rows.length - 1].d);
  const endOfLast = new Date(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth() + 1, 0)).getUTCDate();
  const lastMonthComplete = lastDate.getUTCDate() >= endOfLast - 3;

  const st = supertrend(rows);
  const rs = rsiSeries(rows);
  const vos = volumeOscillator(rows);
  const quarters: QuarterResult[] = [];
  for (let s = firstMonth + 1; s + 2 <= lastMonth; s++) {
    const entryRow = lastOfMonth.get(s - 1) ?? findBefore(rows, s);
    const exitRow = lastOfMonth.get(s + 2);
    if (!entryRow || !exitRow) continue;
    quarters.push({
      label: `${monthLabel(s)} – ${monthLabel(s + 2)}`,
      startMonth: ym(s),
      endMonth: ym(s + 2),
      entryDate: entryRow.d,
      entry: entryRow.c,
      exitDate: exitRow.d,
      exit: exitRow.c,
      gain: exitRow.c - entryRow.c,
      pct: ((exitRow.c - entryRow.c) / entryRow.c) * 100,
      inProgress: s + 2 === lastMonth && !lastMonthComplete,
      entryNav: navOf(entryRow),
      exitNav: navOf(exitRow),
      trend: st[lastIdx.get(s + 2)!],
      rsi: rs[lastIdx.get(s + 2)!],
      vo: vos[lastIdx.get(s + 2)!],
      hits: timeToTargets(rows, lastIdx.get(s + 2)!),
    });
  }
  if (!quarters.length) return null;
  const wins = quarters.filter((q) => q.gain > 0).length;
  const sorted = [...quarters].sort((a, b) => a.pct - b.pct);
  return {
    quarters,
    wins,
    losses: quarters.filter((q) => q.gain < 0).length,
    winRate: (wins / quarters.length) * 100,
    avgPct: quarters.reduce((s, q) => s + q.pct, 0) / quarters.length,
    best: sorted[sorted.length - 1],
    worst: sorted[0],
  };
}

/** Last row strictly before month index `m` (for months with no trading rows). */
function findBefore(rows: HRow[], m: number): HRow | undefined {
  for (let i = rows.length - 1; i >= 0; i--) if (monthIndex(rows[i].d) < m) return rows[i];
  return undefined;
}

/** Days to reach +10/15/20% from the close at rows[from], using each later day's high. */
function timeToTargets(rows: HRow[], from: number): Record<Target, Hit | null> {
  const base = rows[from];
  const hits = {} as Record<Target, Hit | null>;
  for (const t of TARGETS) {
    const goal = base.c * (1 + t / 100);
    let hit: Hit | null = null;
    for (let i = from + 1; i < rows.length; i++) {
      if (rows[i].h >= goal) {
        hit = { date: rows[i].d, tradingDays: i - from, calendarDays: Math.round((rows[i].t - base.t) / 864e5) };
        break;
      }
    }
    hits[t] = hit;
  }
  return hits;
}

/**
 * Supertrend on daily candles (TradingView defaults: ATR period 10, multiplier 3, Wilder's ATR).
 * Bullish when the close is above the line, bearish when below. Entries are null until the ATR has warmed up.
 */
export function supertrend(rows: HRow[], period = ST_PERIOD, mult = ST_MULT): (SupertrendPoint | null)[] {
  const out: (SupertrendPoint | null)[] = new Array(rows.length).fill(null);
  let atr = 0;
  let fu = 0;
  let fl = 0;
  let bull = true;
  let prevSt = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const pc = rows[i - 1].c;
    const tr = Math.max(r.h - r.l, Math.abs(r.h - pc), Math.abs(r.l - pc));
    if (i < period) {
      atr += tr; // accumulate for the seed average
      continue;
    }
    atr = i === period ? (atr + tr) / period : (atr * (period - 1) + tr) / period;
    const hl2 = (r.h + r.l) / 2;
    const up = hl2 + mult * atr;
    const lo = hl2 - mult * atr;
    if (i === period) {
      fu = up;
      fl = lo;
      bull = r.c > hl2;
    } else {
      const nfu = up < fu || pc > fu ? up : fu;
      const nfl = lo > fl || pc < fl ? lo : fl;
      bull = prevSt === fu ? r.c > nfu : r.c >= nfl;
      fu = nfu;
      fl = nfl;
    }
    prevSt = bull ? fl : fu;
    out[i] = { value: prevSt, bull };
  }
  return out;
}

/** RSI on daily closes with Wilder's smoothing (TradingView default, period 14). Null until `period` changes exist. */
export function rsiSeries(rows: HRow[], period = RSI_PERIOD): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < rows.length; i++) {
    const ch = rows[i].c - rows[i - 1].c;
    const g = Math.max(ch, 0);
    const l = Math.max(-ch, 0);
    if (i <= period) {
      gain += g;
      loss += l;
      if (i < period) continue;
      gain /= period;
      loss /= period;
    } else {
      gain = (gain * (period - 1) + g) / period;
      loss = (loss * (period - 1) + l) / period;
    }
    out[i] = loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

function navOf(r: HRow): NavPoint | null {
  return Number.isFinite(r.nav) && r.nav > 0 ? { nav: r.nav, premiumPct: Number.isFinite(r.p) ? r.p : ((r.c - r.nav) / r.nav) * 100 } : null;
}
