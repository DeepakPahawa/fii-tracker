import { useState, type ReactNode } from 'react';
import { inr } from '../format';
import type { Hit, NavPoint } from './momentum';

/** Heat colour for a monthly return. */
export function heat(r: number) {
  const a = Math.min(1, Math.abs(r) / 8);
  return r >= 0 ? `rgba(16,185,129,${0.1 + a * 0.5})` : `rgba(244,63,94,${0.1 + a * 0.5})`;
}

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

/** Hover / focus tip. Fixed-positioned so the table's scroll container can't clip it (native `title` tooltips don't show in the app). */
export function HoverTip({ text, children }: { text: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos({ x: r.left, y: r.top - 6 });
  };
  return (
    <span
      tabIndex={0}
      onMouseEnter={(e) => show(e.currentTarget)}
      onFocus={(e) => show(e.currentTarget)}
      onMouseLeave={() => setPos(null)}
      onBlur={() => setPos(null)}
      className="cursor-default decoration-slate-600 decoration-dotted underline underline-offset-4 outline-none"
    >
      {children}
      {pos && (
        <span
          role="tooltip"
          style={{ position: 'fixed', left: Math.max(8, Math.min(pos.x, window.innerWidth - 330)), top: pos.y, transform: 'translateY(-100%)' }}
          className="pointer-events-none z-50 whitespace-nowrap rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-100 shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** RSI value with its read: bullish at 50 or above, bearish below (70+ / 30- noted as overbought / oversold). */
export function RsiBadge({ rsi }: { rsi: number | null }) {
  if (rsi == null) return <span className="text-slate-600">–</span>;
  const bull = rsi >= 50;
  const note = rsi >= 70 ? 'overbought' : rsi <= 30 ? 'oversold' : '';
  return (
    <span className={`rounded px-1.5 py-0.5 font-medium ${bull ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
      {bull ? 'Bullish' : 'Bearish'} <span className="font-normal opacity-70">· RSI {rsi.toFixed(1)}{note && ` · ${note}`}</span>
    </span>
  );
}

/** How far the exit close sits above (+) or below (−) the Supertrend line, in %. Positive = Bullish, so it orders Bullish above Bearish by strength. */
export const stGap = (exit: number, trend: { value: number } | null) => (trend ? ((exit - trend.value) / exit) * 100 : null);

/** Pill toggle group. */
export function Pills<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-full border border-slate-700 p-0.5">
      {options.map((o) => (
        <button key={String(o.id)} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${value === o.id ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
