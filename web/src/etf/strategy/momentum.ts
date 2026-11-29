// ETF Momentum Strategy, step 1: profit / loss of every rolling 3-month quarter.
// A quarter is ANY three consecutive calendar months (Sep-Oct-Nov, Aug-Sep-Oct, ...), so there are 12 per year.
import type { HRow } from '../analysis/history';

export const TARGETS = [10, 15, 20] as const;
export type Target = (typeof TARGETS)[number];

/** Time for a buy at the quarter's exit close to reach a target. */
export interface Hit {
  date: string;
  tradingDays: number;
  calendarDays: number;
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
