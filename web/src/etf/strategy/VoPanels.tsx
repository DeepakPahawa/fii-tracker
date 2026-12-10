import { useMemo, useState, type ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { HRow } from '../analysis/history';
import { inr, pct } from '../format';
import { tone } from './cells';
import { VO_FAST, VO_HORIZONS, VO_LIMITS, VO_SLOW, useVoLimit, voBuckets, volumeOscillator, voReaction, voZone, type BucketItem, type VoEvent } from './volumeOsc';

const th = 'px-2 py-2 sm:px-3';
const td = 'px-2 py-1.5 sm:px-3';
const fmt = (n: number, d = 2) => (Number.isFinite(n) ? pct(n, d) : '–');
const rate = (n: number) => (Number.isFinite(n) ? `${n.toFixed(0)}%` : '–');

export const VO_DEF = `Volume Oscillator = (EMA ${VO_FAST} of volume − EMA ${VO_SLOW} of volume) ÷ EMA ${VO_SLOW} × 100`;

/** The shared ±limit beyond which VO counts as a surge (above) or a dry-up (below). Changing it here changes it on every strategy page. */
export function VoLimitPicker({ label = 'VO limit' }: { label?: string }) {
  const [limit, setLimit] = useVoLimit();
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-slate-400">{label}</span>
      <div role="group" aria-label="Volume oscillator limit" className="inline-flex rounded-full border border-slate-700 p-0.5">
        {VO_LIMITS.map((m) => (
          <button key={m} type="button" aria-pressed={limit === m} onClick={() => setLimit(m)} className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${limit === m ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`}>±{m}%</button>
        ))}
      </div>
    </div>
  );
}

/** A VO reading coloured by its zone: sky above +limit (surge), amber below −limit (dry-up). */
export function VoBadge({ vo }: { vo: number | null | undefined }) {
  const [limit] = useVoLimit();
  if (vo == null) return <span className="text-slate-600">–</span>;
  const z = voZone(vo, limit);
  const cls = z === 'high' ? 'bg-sky-500/15 text-sky-300' : z === 'low' ? 'bg-amber-500/15 text-amber-300' : 'text-slate-400';
  return (
    <span className={`rounded px-1.5 py-0.5 font-medium ${cls}`} title={z === 'high' ? 'Volume surge' : z === 'low' ? 'Volume dry-up' : 'Normal volume'}>
      {vo > 0 ? '+' : ''}{vo.toFixed(0)}%{z === 'high' ? ' ▲' : z === 'low' ? ' ▼' : ''}
    </span>
  );
}

/**
 * Signals or trades grouped by the VO on their entry day: does the strategy do better when volume is surging,
 * normal, or drying up? `retLabel` names the return being averaged, `hitLabel` an optional yes/no outcome.
 */
export function VoBucketTable({ items, title, retLabel, hitLabel, note }: { items: BucketItem[]; title: ReactNode; retLabel: string; hitLabel?: string; note?: ReactNode }) {
  const [limit] = useVoLimit();
  const b = useMemo(() => voBuckets(items, limit), [items, limit]);
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
        <VoLimitPicker />
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th className={th}>VO on entry day</th>
              <th className={`${th} text-right`}>Count</th>
              {hitLabel && <th className={`${th} text-right`}>{hitLabel}</th>}
              <th className={`${th} text-right`}>Avg {retLabel}</th>
              <th className={`${th} text-right`}>Positive</th>
            </tr>
          </thead>
          <tbody>
            {b.map((x) => (
              <tr key={x.zone} className={`border-t border-slate-800/70 ${x.zone === 'high' ? 'bg-sky-500/5' : x.zone === 'low' ? 'bg-amber-500/5' : ''}`}>
                <td className={`${td} ${x.zone === 'high' ? 'text-sky-300' : x.zone === 'low' ? 'text-amber-300' : 'text-slate-300'}`}>{x.label}</td>
                <td className={`${td} text-right text-slate-300`}>{x.n}</td>
                {hitLabel && <td className={`${td} text-right text-slate-300`}>{x.hitKnown ? `${x.hits}/${x.hitKnown} (${((x.hits / x.hitKnown) * 100).toFixed(0)}%)` : '–'}</td>}
                <td className={`${td} text-right font-medium ${Number.isFinite(x.avgRet) ? tone(x.avgRet) : 'text-slate-600'}`}>{fmt(x.avgRet)}{x.withRet < x.n && <span className="font-normal text-slate-500"> · {x.withRet} closed</span>}</td>
                <td className={`${td} text-right text-slate-300`}>{rate(x.winRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">{VO_DEF}, read on the entry day. {note}</p>
    </section>
  );
}

/**
 * Per-instrument reaction study: VO over the last year with the ±limit lines, what the price did after VO crossed
 * beyond the limit (vs every day as a baseline), and the latest breaches.
 */
export function VoReactionPanel({ rows, symbol, picker }: { rows: HRow[]; symbol: string; picker?: ReactNode }) {
  const [limit] = useVoLimit();
  const [span, setSpan] = useState(250);
  const r = useMemo(() => voReaction(rows, limit), [rows, limit]);
  const vo = volumeOscillator(rows);
  const chart = useMemo(() => {
    const from = Math.max(0, rows.length - span);
    return rows.slice(from).map((x, k) => ({ d: x.d, vo: vo[from + k] == null ? null : Math.round(vo[from + k]! * 10) / 10, c: x.c }));
  }, [rows, vo, span]);
  let lastI = rows.length - 1;
  while (lastI >= 0 && vo[lastI] == null) lastI--;
  const recent = useMemo(
    () => [...r.surge.map((e) => ({ e, kind: 'surge' as const })), ...r.dry.map((e) => ({ e, kind: 'dry' as const }))].sort((a, b) => b.e.i - a.e.i).slice(0, 15),
    [r],
  );
  const base = r.stats[0].s;

  return (
    <section className="space-y-3 rounded-xl border border-sky-900/60 bg-slate-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">Volume Oscillator · {symbol}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{VO_DEF}. Above +{limit}% = volume surge, below −{limit}% = volume dry-up.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {picker}
          <VoLimitPicker />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Latest VO', lastI >= 0 ? <VoBadge key="b" vo={vo[lastI]} /> : '–', lastI >= 0 ? rows[lastI].d : 'no volume data'],
          [`Surges (cross > +${limit}%)`, String(r.surge.length), `${r.daysAbove} of ${r.daysWithVo} days above`],
          [`Dry-ups (cross < −${limit}%)`, String(r.dry.length), `${r.daysBelow} of ${r.daysWithVo} days below`],
          ['After a surge, 5 days', fmt(r.stats[1].s.avg[5]), `vs ${fmt(base.avg[5])} on any day`],
        ].map(([k, v, sub]) => (
          <div key={String(k)} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-500">{k}</div>
            <div className="mt-1 text-lg font-semibold text-slate-100">{v}</div>
            <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      <div>
        <div className="mb-1 flex items-center gap-2 text-xs">
          {[[120, '6M'], [250, '1Y'], [750, '3Y']].map(([n, l]) => (
            <button key={l} type="button" aria-pressed={span === n} onClick={() => setSpan(Number(n))} className={`rounded-full border px-2.5 py-0.5 ${span === n ? 'border-sky-500 text-sky-300' : 'border-slate-700 text-slate-400 hover:text-slate-100'}`}>{l}</button>
          ))}
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer>
            <LineChart data={chart} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
              <XAxis dataKey="d" tick={{ fill: '#64748b', fontSize: 11 }} minTickGap={60} />
              <YAxis yAxisId="vo" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v: number) => `${v}%`} width={52} />
              <YAxis yAxisId="c" orientation="right" domain={['auto', 'auto']} tick={{ fill: '#475569', fontSize: 11 }} width={56} />
              <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', fontSize: 12 }} formatter={(v, n) => (n === 'vo' ? [`${v}%`, 'VO'] : [inr(Number(v)), 'Close'])} />
              <ReferenceLine yAxisId="vo" y={limit} stroke="#38bdf8" strokeDasharray="4 4" />
              <ReferenceLine yAxisId="vo" y={-limit} stroke="#f59e0b" strokeDasharray="4 4" />
              <ReferenceLine yAxisId="vo" y={0} stroke="#334155" />
              <Line yAxisId="c" type="monotone" dataKey="c" stroke="#475569" dot={false} strokeWidth={1} isAnimationActive={false} />
              <Line yAxisId="vo" type="monotone" dataKey="vo" stroke="#38bdf8" dot={false} strokeWidth={1.3} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-slate-500">Blue line: VO (left axis), dashed lines at ±{limit}%. Grey line: closing price (right axis). Gaps are days with no volume.</p>
      </div>

      <div>
        <h4 className="mb-1 text-sm font-semibold text-slate-100">How the price reacted after VO went beyond ±{limit}%</h4>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full whitespace-nowrap text-xs sm:text-sm">
            <thead className="bg-slate-900 text-left text-xs text-slate-400">
              <tr>
                <th className={th}>Event</th>
                <th className={`${th} text-right`}>Events</th>
                {VO_HORIZONS.map((h) => <th key={h} className={`${th} text-right`}>Next {h}d avg · up %</th>)}
                <th className={`${th} text-right`}>Avg best high / worst low (10d)</th>
              </tr>
            </thead>
            <tbody>
              {r.stats.map(({ key, label, s }) => (
                <tr key={key} className={`border-t border-slate-800/70 ${key === 'all' ? 'text-slate-500' : ''}`}>
                  <td className={`${td} ${key.startsWith('surge') ? 'text-sky-300' : key === 'dry' ? 'text-amber-300' : 'text-slate-400'} ${key.length > 5 ? 'pl-6 sm:pl-7' : ''}`}>{label}</td>
                  <td className={`${td} text-right text-slate-300`}>{s.n}</td>
                  {VO_HORIZONS.map((h) => (
                    <td key={h} className={`${td} text-right`}>
                      <span className={Number.isFinite(s.avg[h]) ? tone(s.avg[h]) : 'text-slate-600'}>{fmt(s.avg[h])}</span>
                      <span className="text-slate-500"> · {rate(s.win[h])}</span>
                    </td>
                  ))}
                  <td className={`${td} text-right`}><span className="text-emerald-400/80">{fmt(s.maxUp, 1)}</span> <span className="text-slate-600">/</span> <span className="text-rose-400/80">{fmt(s.maxDown, 1)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          An event is the first day VO closes beyond the limit after being inside it. Returns are close-to-close from the event day&apos;s close; “up %” is the share of events that were higher after that many days. Compare each row with the baseline: a surge row well above it means volume bursts here have tended to lead to follow-through, below it means they tended to mark exhaustion.
        </p>
      </div>

      {recent.length > 0 && (
        <div>
          <h4 className="mb-1 text-sm font-semibold text-slate-100">Latest breaches</h4>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full whitespace-nowrap text-xs sm:text-sm">
              <thead className="bg-slate-900 text-left text-xs text-slate-400">
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Event</th>
                  <th className={`${th} text-right`}>VO</th>
                  <th className={`${th} text-right`}>Close</th>
                  <th className={`${th} text-right`}>Day move</th>
                  {VO_HORIZONS.map((h) => <th key={h} className={`${th} text-right`}>+{h}d</th>)}
                </tr>
              </thead>
              <tbody>
                {recent.map(({ e, kind }: { e: VoEvent; kind: 'surge' | 'dry' }) => (
                  <tr key={`${kind}-${e.i}`} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                    <td className={`${td} text-slate-100`}>{e.date}</td>
                    <td className={`${td} ${kind === 'surge' ? 'text-sky-300' : 'text-amber-300'}`}>{kind === 'surge' ? `Surge${e.day > 0 ? ' · up day' : e.day < 0 ? ' · down day' : ''}` : 'Dry-up'}</td>
                    <td className={`${td} text-right`}><VoBadge vo={e.vo} /></td>
                    <td className={`${td} text-right text-slate-300`}>{inr(e.close)}</td>
                    <td className={`${td} text-right ${Number.isFinite(e.day) ? tone(e.day) : ''}`}>{fmt(e.day)}</td>
                    {VO_HORIZONS.map((h) => <td key={h} className={`${td} text-right ${Number.isFinite(e.fwd[h]) ? tone(e.fwd[h]) : 'text-slate-600'}`}>{Number.isFinite(e.fwd[h]) ? pct(e.fwd[h], 1) : 'pending'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

/** Symbol picker + reaction panel for pages that hold several instruments' histories. */
export function VoMultiPanel({ data }: { data: { symbol: string; rows: HRow[] }[] }) {
  const syms = useMemo(() => data.map((d) => d.symbol).sort(), [data]);
  const [sym, setSym] = useState('');
  const pick = sym && syms.includes(sym) ? sym : syms[0];
  const rows = data.find((d) => d.symbol === pick)?.rows;
  if (!rows) return null;
  return (
    <VoReactionPanel
      rows={rows}
      symbol={pick}
      picker={
        <select aria-label="Instrument for the volume oscillator" value={pick} onChange={(e) => setSym(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500">
          {syms.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      }
    />
  );
}
