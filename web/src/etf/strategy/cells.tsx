import { inr, signed } from '../format';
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

export const navCell = (n: NavPoint | null) =>
  n ? (
    <span className="text-slate-300">
      {inr(n.nav)} <span className={n.premiumPct >= 0 ? 'text-amber-300/80' : 'text-sky-300/80'}>({signed(n.premiumPct)}%)</span>
    </span>
  ) : (
    <span className="text-slate-600">–</span>
  );

