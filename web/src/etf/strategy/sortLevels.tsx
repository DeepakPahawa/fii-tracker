// Up to three stacked sorts, in the order they were added: each new one is applied on top of the previous ones,
// so the LAST level decides the order and the earlier ones only order rows that tie on it.
export interface SortLevel<K extends string> {
  key: K;
  desc: boolean;
}

export const MAX_LEVELS = 3;

type Value = number | string | null;

/** Comparator: the last level is the primary key, earlier levels break its ties; missing values (null) always sink to the bottom. */
export function multiSort<T, K extends string>(items: T[], levels: SortLevel<K>[], get: (item: T, key: K) => Value): T[] {
  return [...items].sort((a, b) => {
    for (let i = levels.length - 1; i >= 0; i--) {
      const { key, desc } = levels[i];
      const x = get(a, key);
      const y = get(b, key);
      if (x == null || y == null) {
        if (x == null && y == null) continue;
        return x == null ? 1 : -1;
      }
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      if (c) return desc ? -c : c;
    }
    return 0;
  });
}

/** Header click: put `key` on top as the newest level (or flip it when it already is), dropping any older copy of it. */
export function promote<K extends string>(levels: SortLevel<K>[], key: K, defaultDesc = true): SortLevel<K>[] {
  const top = levels[levels.length - 1];
  if (top?.key === key) return [...levels.slice(0, -1), { key, desc: !top.desc }];
  return [...levels.filter((l) => l.key !== key), { key, desc: defaultDesc }].slice(-MAX_LEVELS);
}

export function SortBuilder<K extends string>({
  options,
  levels,
  onChange,
}: {
  options: { key: K; label: string; trend?: boolean }[];
  levels: SortLevel<K>[];
  onChange: (l: SortLevel<K>[]) => void;
}) {
  const isTrend = (k: K) => !!options.find((o) => o.key === k)?.trend;
  const sel = 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-emerald-500';
  const slots = Math.min(levels.length + 1, MAX_LEVELS);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <span className="text-slate-400">Sort</span>
      {Array.from({ length: slots }, (_, i) => {
        const lv = levels[i];
        const taken = new Set(levels.filter((_, j) => j !== i).map((l) => l.key));
        return (
          <span key={i} className="inline-flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{i === 0 ? 'first' : 'then on top'}</span>
            <select
              aria-label={`Sort level ${i + 1}`}
              value={lv?.key ?? ''}
              onChange={(e) => {
                const key = e.target.value as K | '';
                if (!key) return onChange(levels.slice(0, i));
                const next = levels.slice();
                next[i] = { key, desc: lv?.desc ?? true };
                onChange(next);
              }}
              className={sel}
            >
              {i > 0 && <option value="">None</option>}
              {i === 0 && !lv && <option value="">Choose…</option>}
              {options.filter((o) => !taken.has(o.key)).map((o) => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
            </select>
            {lv && (
              <button
                type="button"
                onClick={() => onChange(levels.map((l, j) => (j === i ? { ...l, desc: !l.desc } : l)))}
                className="rounded-lg border border-slate-700 px-2 py-1.5 text-xs text-slate-200 hover:border-emerald-500"
              >
                {isTrend(lv.key) ? (lv.desc ? '▲ Bullish first' : '▼ Bearish first') : lv.desc ? '↓ High → Low' : '↑ Low → High'}
              </button>
            )}
          </span>
        );
      })}
      {levels.length > 1 && (
        <span className="text-xs text-slate-500">Order of priority: {[...levels].reverse().map((l) => options.find((o) => o.key === l.key)?.label ?? l.key).join(' → ')}</span>
      )}
      {levels.length > 1 && (
        <button type="button" onClick={() => onChange(levels.slice(-1))} className="text-xs text-slate-500 underline-offset-2 hover:text-slate-200 hover:underline">
          clear extra levels
        </button>
      )}
    </div>
  );
}
