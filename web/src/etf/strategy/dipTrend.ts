// 3% down + EMA + RSI: buy an ETF after it falls a set % from its peak inside a daily uptrend (EMA 50 above EMA 200, RSI(14)
// above 50 at the peak). Every fall level from FALLS is its own signal set; then days to each of DIP_TARGETS above the
// signal-day close, measured like the reference page (first daily high at the target).
import type { HRow } from '../analysis/history';
import { rsiSeries } from './momentum';
import type { EmaPair } from './poolEngine';
import { RSI_MIN, ema, fwd10, type FlipSignal, type Reach } from './stRsiFlip';

export const TREND: EmaPair = { fast: 50, slow: 200 };
export { RSI_MIN };
/** Fall from the peak close, % — each level is a separate signal set. */
export const FALLS = [8, 9, 10, 11, 12, 13, 14, 15] as const;
export type Fall = (typeof FALLS)[number];
/** Highest target first. */
export const DIP_TARGETS = [10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
export type DipTarget = (typeof DIP_TARGETS)[number];

export interface DipSignal extends FlipSignal {
  reach: Record<number, Reach | null>;
  fall: Fall;
  /** The peak close the fall is measured from, and its date. */
  peak: number;
  peakDate: string;
  /** Close ÷ peak − 1 on the signal day, % (at or below −fall). */
  drop: number;
}

export interface DipSummary {
  target: number;
  count: number;
  hit: number;
  hitRate: number;
  avgDays: number;
  medianDays: number;
}

/** First day after `i` whose high reaches the close × (1 + t%), for every target in `targets` (DIP_TARGETS by default). */
export function dipReach(rows: HRow[], i: number, targets: readonly number[] = DIP_TARGETS): Record<number, Reach | null> {
  const price = rows[i].c;
  const reach: Record<number, Reach | null> = {};
  // Targets are checked from the lowest up, so each search starts where the lower target was hit.
  let from = i + 1;
  for (const t of [...targets].reverse()) {
    const goal = price * (1 + t / 100);
    let hit: Reach | null = null;
    for (let j = from; j < rows.length; j++) {
      if (rows[j].h >= goal) {
        hit = { date: rows[j].d, tradingDays: j - i, calendarDays: Math.round((rows[j].t - rows[i].t) / 864e5) };
        from = j;
        break;
      }
    }
    reach[t] = hit;
    if (!hit) from = rows.length;
  }
  return reach;
}

/** Signals for one fall level. The peak is the highest close since EMA 50 last crossed above EMA 200 on a day with RSI(14)
 * above 50; a level fires once, on the first close at least `fall`% below that peak while EMA 50 is still above EMA 200, and
 * fires again only after a close above the peak (a new peak). The trend ending clears the peak. */
export function runDip(rows: HRow[], fall: Fall): { signals: DipSignal[] } {
  const fast = ema(rows, TREND.fast);
  const slow = ema(rows, TREND.slow);
  const rs = rsiSeries(rows);
  const signals: DipSignal[] = [];
  let peak = -1;
  let peakI = -1;
  let fired = false;
  for (let i = 0; i < rows.length; i++) {
    const f = fast[i], s = slow[i], rsi = rs[i];
    if (f == null || s == null || rsi == null || !(f > s)) {
      peak = -1;
      peakI = -1;
      fired = false;
      continue;
    }
    const c = rows[i].c;
    if (c > peak) {
      // A new high counts as the peak only on a day the uptrend is confirmed by RSI.
      if (rsi > RSI_MIN) {
        peak = c;
        peakI = i;
        fired = false;
      }
      continue;
    }
    if (peakI < 0 || fired) continue;
    const drop = (c / peak - 1) * 100;
    if (drop > -fall) continue;
    fired = true;
    signals.push({ date: rows[i].d, price: c, rsi, ema9: f, ema26: s, fall, peak, peakDate: rows[peakI].d, drop, reach: dipReach(rows, i), fwd10: fwd10(rows, i) });
  }
  return { signals };
}

/** Hit count, hit rate and days to each target over a list of signals. */
export function dipSummary(signals: { reach: Record<number, Reach | null> }[]): DipSummary[] {
  return DIP_TARGETS.map((target) => {
    const d = signals.map((s) => s.reach[target]?.tradingDays).filter((x): x is number => x != null).sort((x, y) => x - y);
    const n = d.length;
    return {
      target,
      count: signals.length,
      hit: n,
      hitRate: signals.length ? (n / signals.length) * 100 : 0,
      avgDays: n ? d.reduce((x, y) => x + y, 0) / n : 0,
      medianDays: n ? (n % 2 ? d[(n - 1) / 2] : (d[n / 2 - 1] + d[n / 2]) / 2) : 0,
    };
  });
}
