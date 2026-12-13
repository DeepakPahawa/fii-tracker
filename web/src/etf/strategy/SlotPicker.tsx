import { SLOT_CHOICES, slotPct } from './poolEngine';

/** How many equal slots the pool is split into. Every trade takes one free slot; a slot is used again only after its trade sells. */
export default function SlotPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const chip = (on: boolean) => `rounded-full px-3 py-1 text-sm font-medium transition-colors ${on ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-slate-400">Invest per trade</span>
      <div role="group" aria-label="Slots" className="inline-flex flex-wrap rounded-full border border-slate-700 p-0.5">
        {SLOT_CHOICES.map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)} className={chip(value === n)}>
            {slotPct(n)} · {n} trades
          </button>
        ))}
      </div>
      <span className="text-xs text-slate-500">One slot per trade; a slot is used again only after its trade sells, and keeps its profit.</span>
    </div>
  );
}
