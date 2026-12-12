// A results table where every column sorts (click its header) and filters (min / max for numbers, "contains" for text).
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { multiSort, promote, type SortLevel } from '../etf/strategy/sortLevels';

export interface Col<T> {
  key: string;
  head: string;
  title?: string;
  /** Header over a run of columns, e.g. "Before 2021". */
  group?: string;
  kind: 'num' | 'text';
  get: (r: T) => number | string | null;
  fmt?: (r: T) => ReactNode;
  /** First click sorts highest first (default for numbers) or lowest first. */
  desc?: boolean;
}

export type Filter = { min?: string; max?: string; text?: string };

const inputCls = 'w-14 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-right text-[11px] text-slate-200 outline-none focus:border-accent';

export function ResearchTable<T>({
  rows, cols, rowKey, sort, onSort, filters, onFilters, defaultFilters = {}, detail, actions, highlight,
}: {
  rows: T[];
  cols: Col<T>[];
  rowKey: (r: T) => string;
  sort: SortLevel<string>[];
  onSort: (s: SortLevel<string>[]) => void;
  filters: Record<string, Filter>;
  onFilters: (f: Record<string, Filter>) => void;
  defaultFilters?: Record<string, Filter>;
  /** Shown under a row when it is opened. */
  detail?: (r: T) => ReactNode;
  /** Buttons in the last column. */
  actions?: (r: T) => ReactNode;
  highlight?: (r: T) => boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const byKey = useMemo(() => new Map(cols.map((c) => [c.key, c])), [cols]);

  const shown = useMemo(() => {
    const kept = rows.filter((r) =>
      cols.every((c) => {
        const f = filters[c.key];
        if (!f) return true;
        const v = c.get(r);
        if (c.kind === 'text') return !f.text || String(v ?? '').toLowerCase().includes(f.text.toLowerCase());
        const lo = f.min?.trim() ? Number(f.min) : null;
        const hi = f.max?.trim() ? Number(f.max) : null;
        if (lo == null && hi == null) return true;
        if (typeof v !== 'number') return false;
        return (lo == null || Number.isNaN(lo) || v >= lo) && (hi == null || Number.isNaN(hi) || v <= hi);
      }),
    );
    return multiSort(kept, sort, (r, k) => byKey.get(k)?.get(r) ?? null);
  }, [rows, cols, filters, sort, byKey]);

  const setF = (key: string, patch: Filter) => onFilters({ ...filters, [key]: { ...filters[key], ...patch } });
  const primary = sort[sort.length - 1];
  const groups: { name: string; span: number }[] = [];
  for (const c of cols) {
    const g = c.group ?? '';
    if (groups.length && groups[groups.length - 1].name === g) groups[groups.length - 1].span++;
    else groups.push({ name: g, span: 1 });
  }
  const anyGroup = groups.some((g) => g.name);
  const span = cols.length + (actions ? 1 : 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
        <span>
          {shown.length} of {rows.length} variants
        </span>
        <button type="button" onClick={() => onFilters(defaultFilters)} className="rounded-full border border-slate-700 px-3 py-1 text-slate-300 hover:text-slate-100">
          Reset filters
        </button>
        <button type="button" onClick={() => onFilters({})} className="rounded-full border border-slate-700 px-3 py-1 text-slate-300 hover:text-slate-100">
          Clear all filters
        </button>
        <span className="text-slate-500">Click a header to sort · type in the boxes under it to filter (min / max) · click a row for its years.</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            {anyGroup && (
              <tr>
                {groups.map((g, k) => (
                  <th key={k} colSpan={g.span} className={`px-2 pt-2 text-center sm:px-3 ${g.name ? 'border-l border-slate-700' : ''}`}>{g.name}</th>
                ))}
                {actions && <th />}
              </tr>
            )}
            <tr>
              {cols.map((c, k) => {
                const on = primary?.key === c.key;
                const first = k === 0 || (cols[k - 1].group ?? '') !== (c.group ?? '');
                return (
                  <th key={c.key} title={c.title} className={`px-2 py-1.5 sm:px-3 ${c.kind === 'num' ? 'text-right' : ''} ${first && c.group ? 'border-l border-slate-700' : ''}`}>
                    <button type="button" aria-pressed={on} onClick={() => onSort(promote(sort, c.key, c.desc ?? c.kind === 'num'))} className={on ? 'text-slate-100' : 'hover:text-slate-100'}>
                      {c.head}{on ? (primary.desc ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                );
              })}
              {actions && <th className="px-2 py-1.5 sm:px-3" />}
            </tr>
            <tr>
              {cols.map((c, k) => {
                const f = filters[c.key] ?? {};
                const first = k === 0 || (cols[k - 1].group ?? '') !== (c.group ?? '');
                return (
                  <th key={c.key} className={`px-2 pb-1.5 sm:px-3 ${c.kind === 'num' ? 'text-right' : ''} ${first && c.group ? 'border-l border-slate-700' : ''}`}>
                    {c.kind === 'text' ? (
                      <input aria-label={`${c.head} contains`} placeholder="contains" value={f.text ?? ''} onChange={(e) => setF(c.key, { text: e.target.value })} className={`${inputCls} w-28 text-left`} />
                    ) : (
                      <span className="inline-flex gap-1">
                        <input aria-label={`${c.head} at least`} placeholder="min" inputMode="decimal" value={f.min ?? ''} onChange={(e) => setF(c.key, { min: e.target.value })} className={inputCls} />
                        <input aria-label={`${c.head} at most`} placeholder="max" inputMode="decimal" value={f.max ?? ''} onChange={(e) => setF(c.key, { max: e.target.value })} className={inputCls} />
                      </span>
                    )}
                  </th>
                );
              })}
              {actions && <th />}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const key = rowKey(r);
              return (
                <Fragment key={key}>
                  <tr onClick={() => detail && setOpen(open === key ? null : key)} className={`border-t border-slate-800/70 hover:bg-slate-900/50 ${detail ? 'cursor-pointer' : ''} ${highlight?.(r) ? 'bg-amber-500/10' : ''} ${open === key ? 'bg-slate-900/70' : ''}`}>
                    {cols.map((c, k) => {
                      const first = k === 0 || (cols[k - 1].group ?? '') !== (c.group ?? '');
                      const v = c.get(r);
                      return (
                        <td key={c.key} className={`px-2 py-1.5 sm:px-3 ${c.kind === 'num' ? 'text-right tabular-nums' : ''} ${first && c.group ? 'border-l border-slate-800' : ''} text-slate-300`}>
                          {c.fmt ? c.fmt(r) : v == null ? '–' : String(v)}
                        </td>
                      );
                    })}
                    {actions && (
                      <td className="px-2 py-1.5 sm:px-3" onClick={(e) => e.stopPropagation()}>
                        {actions(r)}
                      </td>
                    )}
                  </tr>
                  {open === key && detail && (
                    <tr className="border-t border-slate-800/70 bg-slate-950/60">
                      <td colSpan={span} className="px-3 py-3">{detail(r)}</td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!shown.length && (
              <tr>
                <td colSpan={span} className="px-3 py-4 text-center text-slate-500">No variant passes these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
