import { useMemo } from 'react';
import { starred, useEtfList } from './etfList';
import { useSectors } from './sector';

/** ETF dropdown grouped by sector; starred ETFs carry a ★ in front. */
export default function EtfSelect({ id, value, onChange }: { id: string; value: string; onChange: (s: string) => void }) {
  const etfs = useEtfList();
  const sectors = useSectors();
  const groups = useMemo(() => {
    const m = new Map<string, typeof etfs>();
    for (const e of etfs) {
      const k = sectors?.get(e.symbol)?.sector ?? 'ETFs';
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [etfs, sectors]);
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500 sm:px-3">
      {groups.map(([sector, list]) => (
        <optgroup key={sector} label={`${sector} (${list.length})`}>
          {list.map((e) => (
            <option key={e.symbol} value={e.symbol}>{starred(e.symbol) ? '★ ' : ''}{e.symbol} · {e.name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
