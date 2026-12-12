// EMA 8/21 cross + market filter: the daily EMA 8 crosses above EMA 21 with RSI(14) above 50, taken only while the market
// (NIFTYBEES) closes above its 200-day average. Chosen on the Signal research pages; its results there and on its own page
// are worked out from the loaded data, never typed in.
import type { HRow } from '../analysis/history';
import { rsiSeries } from './momentum';
import { MARKET, TREND_DAYS, sma, type EmaPair } from './poolEngine';
import { RSI_MIN, ema, fwd10, reachFrom, summarize, type FlipSignal, type FlipSummary } from './stRsiFlip';

export const PAIR: EmaPair = { fast: 8, slow: 21 };
/** The market the filter reads, and its average length (the pool engine's market-regime filter uses the same). */
export { MARKET, TREND_DAYS };

export interface RegimeSignal extends FlipSignal {
  /** NIFTYBEES close and its 200-day average on the last market day on or before the signal. */
  mClose: number;
  mSma: number;
}

export interface RegimeOutcome {
  signals: RegimeSignal[];
  summary: FlipSummary[];
}

/** A signal engine bound to the market's rows. With no market data no signal passes the filter. */
export function regimeEngine(market: HRow[]): (rows: HRow[]) => RegimeOutcome {
  const mSma = sma(market, TREND_DAYS);
  const mAt = (date: string) => {
    let lo = 0;
    let hi = market.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (market[mid].d <= date) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };
  return (rows) => {
    const fast = ema(rows, PAIR.fast);
    const slow = ema(rows, PAIR.slow);
    const rs = rsiSeries(rows);
    const signals: RegimeSignal[] = [];
    for (let i = 1; i < rows.length; i++) {
      const f = fast[i], s = slow[i], pf = fast[i - 1], ps = slow[i - 1], rsi = rs[i];
      if (f == null || s == null || pf == null || ps == null || rsi == null) continue;
      if (!(pf <= ps && f > s && rsi > RSI_MIN)) continue;
      const m = mAt(rows[i].d);
      const avg = m >= 0 ? mSma[m] : null;
      if (avg == null || !(market[m].c > avg)) continue;
      signals.push({ date: rows[i].d, price: rows[i].c, rsi, ema9: f, ema26: s, mClose: market[m].c, mSma: avg, reach: reachFrom(rows, i), fwd10: fwd10(rows, i) });
    }
    return { signals, summary: summarize(signals) };
  };
}
