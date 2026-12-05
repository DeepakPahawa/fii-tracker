const PRESETS = [10, 20, 25, 33, 50, 100];

/** Share of the pool each trade takes; 0 = all free cash split across the day's signals. */
export default function AllocPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const chip = (on: boolean) => `rounded-full px-3 py-1 text-sm font-medium transition-colors ${on ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-slate-400">Invest per trade</span>
      <div role="group" aria-label="Share of the pool per trade" className="inline-flex flex-wrap rounded-full border border-slate-700 p-0.5">
        <button type="button" aria-pressed={value === 0} onClick={() => onChange(0)} className={chip(value === 0)} title="All free cash, split equally across the day's signals; a lone signal takes at most 50%">All cash, split</button>
        {PRESETS.map((p) => (
          <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)} className={chip(value === p)}>{p}%</button>
        ))}
      </div>
      <label htmlFor="alloc" className="text-slate-400">or</label>
      <input id="alloc" type="number" min={1} max={100} step={1} value={value || ''} placeholder="custom %" onChange={(e) => onChange(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-emerald-500" />
      <span className="text-xs text-slate-500">% of the pool (free cash + open trades at cost). A signal is skipped if the free cash cannot cover a full slice.</span>
    </div>
  );
}
