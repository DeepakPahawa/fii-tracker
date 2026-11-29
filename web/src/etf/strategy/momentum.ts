// ETF Momentum Strategy: for every rolling 3-month quarter, buy at the close of the last trading day
// before the quarter's first month (no exit rule), then measure how long the ETF takes to make +10%, +15% and +20%.
// A quarter is ANY three consecutive calendar months (Sep-Oct-Nov, Aug-Sep-Oct, ...), so 12 per year.
import type { HRow } from '../analysis/history';

export const TARGETS = [10, 15, 20] as const;
export type Target = (typeof TARGETS)[number];

export interface Hit {
  date: string;
  tradingDays: number;
  calendarDays: number;
}

export interface QuarterResult {
  label: string; // "Sep 2016 – Nov 2016"
  startMonth: string; // yyyy-mm
  entryDate: string;
  entry: number;
  /** First day the daily high reached entry × (1 + target), or null if it never did in the available data. */
  hits: Record<Target, Hit | null>;
}

export interface TargetStats {
  target: Target;
  reached: number;
  hitRate: number;
  avgTradingDays: number;
  medianTradingDays: number;
  avgCalendarDays: number;
}

export interface StrategyOutcome {
  quarters: QuarterResult[];
  stats: TargetStats[];
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ym = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const monthLabel = (i: number) => `${MON[i % 12]} ${Math.floor(i / 12)}`;
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

export function runEtfMomentumStrategy(rows: HRow[]): StrategyOutcome | null {
  if (rows.length < 2) return null;
  const firstMonth = monthIndex(rows[0].d);
  const lastMonth = monthIndex(rows[rows.length - 1].d);
  // Index of the last row of each month → entry row for the quarter starting the month after.
  const lastIdxOfMonth = new Map<number, number>();
  rows.forEach((r, i) => lastIdxOfMonth.set(monthIndex(r.d), i));

  const quarters: QuarterResult[] = [];
  // Quarters need their three months inside the data (the first month needs a prior close for the entry).
  for (let s = firstMonth + 1; s + 2 <= lastMonth; s++) {
    const ei = lastIdxOfMonth.get(s - 1);
    if (ei === undefined) continue;
    const e = rows[ei];
    const hits = {} as Record<Target, Hit | null>;
    for (const t of TARGETS) {
      const goal = e.c * (1 + t / 100);
      let hit: Hit | null = null;
      for (let i = ei + 1; i < rows.length; i++) {
        if (rows[i].h >= goal) {
          hit = { date: rows[i].d, tradingDays: i - ei, calendarDays: Math.round((rows[i].t - e.t) / 864e5) };
          break;
        }
      }
      hits[t] = hit;
    }
    quarters.push({ label: `${monthLabel(s)} – ${monthLabel(s + 2)}`, startMonth: ym(s), entryDate: e.d, entry: e.c, hits });
  }
  if (!quarters.length) return null;

  const stats = TARGETS.map((t): TargetStats => {
    const h = quarters.map((q) => q.hits[t]).filter((x): x is Hit => x !== null);
    const td = h.map((x) => x.tradingDays).sort((a, b) => a - b);
    const m = td.length >> 1;
    return {
      target: t,
      reached: h.length,
      hitRate: (h.length / quarters.length) * 100,
      avgTradingDays: h.length ? td.reduce((a, b) => a + b, 0) / h.length : NaN,
      medianTradingDays: h.length ? (td.length % 2 ? td[m] : (td[m - 1] + td[m]) / 2) : NaN,
      avgCalendarDays: h.length ? h.reduce((a, b) => a + b.calendarDays, 0) / h.length : NaN,
    };
  });
  return { quarters, stats };
}
