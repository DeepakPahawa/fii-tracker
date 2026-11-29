import { inr } from '../format';
import type { Hit, NavPoint } from './momentum';

export const tone = (n: number) => (n > 0 ? 'text-emerald-400' : n < 0 ? 'text-rose-400' : 'text-slate-400');

export const hitCell = (h: Hit | null) =>
  h ? (
    <span className="text-emerald-400">
      {h.tradingDays}d <span className="text-slate-500">({h.calendarDays} cal)</span>
    </span>
  ) : (
    <span className="text-slate-600">not reached</span>
  );

/** Hover text for an entry / exit price: the day's NAV and the premium or discount of the close to it. */
export const navTitle = (close: number, n: NavPoint | null) =>
  n
    ? `NAV ${inr(n.nav)} · Close ${inr(close)} · ${n.premiumPct >= 0 ? 'Premium' : 'Discount'} ${Math.abs(n.premiumPct).toFixed(2)}%`
    : 'NAV not available';
