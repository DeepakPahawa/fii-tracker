// Per-sector entry conditions for the ★ Starred ETFs · EMA cross page. Each ETF's EMA cross + RSI signal is kept only
// when the condition of its sector group holds on the signal day; the reasons are in etf-strategies-todo.md.
// The sector groups and thresholds below are inputs; every count and rate on the page is worked out from the loaded data.
import type { HRow } from '../analysis/history';
import { ADX_DAYS, ADX_MIN, MARKET, MARKET_SHORT_DAYS, adx, sma, type SymbolData } from './poolEngine';
import { isBankingSector } from './sector';

/** market: NIFTYBEES above its 50-day SMA · adx: the ETF's ADX above ADX_MIN · none: no extra condition.
 * An "own 50-day SMA rising" condition for the other sectors was tested and left out: it removed more fast winners than
 * slow trades in the pool simulation (see etf-strategies-todo.md). */
export type ConditionId = 'market' | 'adx' | 'none';

/** Index, factor and precious-metal ETFs: a cross in a trendless market (low ADX) is the usual slow trade. */
const ADX_SECTORS = ['Broad Market', 'Mid Cap', 'Small Cap', 'Factor / Strategy', 'Gold', 'Silver'];
/** The condition an ETF of `sector` must meet: Banking → market, index / factor / gold / silver → ADX, every other sector → none. */
export function conditionFor(sector: string | undefined): ConditionId {
  if (isBankingSector(sector)) return 'market';
  if (sector && ADX_SECTORS.includes(sector)) return 'adx';
  return 'none';
}

/** Which sectors each condition covers, for the page's rule text. */
export const CONDITION_SECTORS: Record<ConditionId, string> = {
  market: 'Banking',
  adx: ADX_SECTORS.join(', '),
  none: 'every other sector',
};

export const CONDITION_TEXT: Record<ConditionId, string> = {
  market: `${MARKET} above its ${MARKET_SHORT_DAYS}-day SMA`,
  adx: `ADX (${ADX_DAYS}) above ${ADX_MIN}`,
  none: 'no extra condition',
};

/** Index of the last row on or before `date`, or −1. */
function rowAt(rows: HRow[], date: string): number {
  let lo = 0;
  let hi = rows.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].d <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** A test for condition `id` on one ETF's rows: true when the signal on row `i` passes. `all` must hold the NIFTYBEES rows for `market`. */
export function conditionTest(id: ConditionId, rows: HRow[], all: SymbolData[]): (i: number) => boolean {
  switch (id) {
    case 'market': {
      const m = all.find((d) => d.symbol === MARKET)?.rows ?? [];
      const avg = sma(m, MARKET_SHORT_DAYS);
      return (i) => {
        const k = rowAt(m, rows[i].d);
        return k >= 0 && avg[k] != null && m[k].c > avg[k]!;
      };
    }
    case 'adx': {
      const a = adx(rows, ADX_DAYS);
      return (i) => a[i] != null && a[i]! > ADX_MIN;
    }
    default:
      return () => true;
  }
}
