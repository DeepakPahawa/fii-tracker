import { useEffect, useMemo, useState } from 'react';
import { loadHistory } from '../analysis/history';
import { inr, pct, signed } from '../format';
import { runEtfMomentumStrategy, TARGETS, type QuarterResult, type StrategyOutcome } from './momentum';
import { hitCell, HoverTip, navTitle, RsiBadge, stGap, tone } from './cells';
import { multiSort, promote, type SortLevel } from './sortLevels';
import { useSectors } from './sector';
import { starred } from './etfList';
import { VoBadge, VoLimitPicker } from './VoPanels';

interface Loaded {
  symbol: string;
  name: string;
  out: StrategyOutcome;
}
type State = { phase: 'loading'; done: number; total: number } | { phase: 'error'; message: string } | { phase: 'ready'; etfs: Loaded[]; failed: number };
type SortKey = 'ret' | 'sym' | 'sec' | 'st' | 'rsi' | 'vo';

const CONCURRENCY = 8;

export default function QuarterScan({ onOpenEtf }: { onOpenEtf: (symbol: string) => void }) {
  const [state, setState] = useState<State>({ phase: 'loading', done: 0, total: 0 });
  const [quarter, setQuarter] = useState('');
  const [levels, setLevels] = useState<SortLevel<SortKey>[]>([{ key: 'ret', desc: true }]);
  const [sectorFilter, setSectorFilter] = useState('');
  const sectors = useSectors();

  useEffect(() => {
    const ac = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/etf-history/manifest.json`, { signal: ac.signal, cache: 'no-cache' });
        if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
        const manifest = (await res.json()) as { etfs: Record<string, { scheme?: string }> };
        const symbols = Object.keys(manifest.etfs);
        const etfs: Loaded[] = [];
        let done = 0;
        let failed = 0;
        let next = 0;
        setState({ phase: 'loading', done: 0, total: symbols.length });
        const worker = async () => {
          while (next < symbols.length && !ac.signal.aborted) {
            const symbol = symbols[next++];
            try {
              const out = runEtfMomentumStrategy(await loadHistory(symbol, ac.signal));
              if (out) etfs.push({ symbol, name: manifest.etfs[symbol].scheme ?? symbol, out });
              else failed++;
            } catch {
              failed++;
            }
            done++;
            if (!ac.signal.aborted) setState({ phase: 'loading', done, total: symbols.length });
          }
        };
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
        if (!ac.signal.aborted) setState({ phase: 'ready', etfs, failed });
      } catch (e) {
        if (!ac.signal.aborted) setState({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => ac.abort();
  }, []);

  // Every quarter present in any ETF, newest first.
  const quarters = useMemo(() => {
    if (state.phase !== 'ready') return [];
    const m = new Map<string, string>();
    for (const e of state.etfs) for (const q of e.out.quarters) m.set(q.startMonth, q.label);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([key, label]) => ({ key, label }));
  }, [state]);

  const selected = quarter || quarters[0]?.key || '';

  const rows = useMemo(() => {
    if (state.phase !== 'ready') return [];
    const r: { etf: Loaded; q: QuarterResult }[] = [];
    for (const etf of state.etfs) {
      const q = etf.out.quarters.find((x) => x.startMonth === selected);
      if (q && (!sectorFilter || sectors?.get(etf.symbol)?.sector === sectorFilter)) r.push({ etf, q });
    }
    return multiSort(r, [{ key: 'ret', desc: true }, ...levels], (x, k) =>
      k === 'ret' ? x.q.pct : k === 'st' ? stGap(x.q.exit, x.q.trend) : k === 'rsi' ? x.q.rsi : k === 'vo' ? x.q.vo : k === 'sec' ? sectors?.get(x.etf.symbol)?.sector ?? '' : x.etf.symbol,
    );
  }, [state, selected, levels, sectorFilter, sectors]);

  const sectorOptions = useMemo(() => (sectors ? [...new Set([...sectors.values()].map((s) => s.sector))].sort() : []), [sectors]);

  if (state.phase === 'error') return <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>;
  if (state.phase === 'loading')
    return (
      <p role="status" className="flex items-center gap-3 text-sm text-slate-400">
        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
        Loading ETF histories… {state.done} of {state.total || '…'}
      </p>
    );

  const wins = rows.filter((r) => r.q.gain > 0).length;
  const avg = rows.length ? rows.reduce((s, r) => s + r.q.pct, 0) / rows.length : 0;
  const inProgress = rows.some((r) => r.q.inProgress);
  const sortBtn = (k: SortKey, label: string, defaultDesc = true) => (
    <button type="button" onClick={() => setLevels(promote(levels, k, defaultDesc))} className="hover:text-slate-100">
      {label}{levels[levels.length - 1]?.key === k ? (levels[levels.length - 1].desc ? ' ↓' : ' ↑') : ''}
    </button>
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">ETF Momentum Strategy · all ETFs</h2>
        <p className="mt-1 text-sm text-slate-400">Pick a quarter (any 3 consecutive months) to see how every ETF did in it. The latest quarter is selected by default. Click an ETF to see all its quarters.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label htmlFor="quarter" className="text-sm text-slate-400">Quarter</label>
          <select
            id="quarter"
            value={selected}
            onChange={(e) => setQuarter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
          >
            {quarters.map((q, i) => (
              <option key={q.key} value={q.key}>{q.label}{i === 0 ? ' (latest)' : ''}</option>
            ))}
          </select>
          {sectorOptions.length > 0 && (
            <>
              <label htmlFor="sector" className="ml-2 text-sm text-slate-400">Sector</label>
              <select
                id="sector"
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
              >
                <option value="">All sectors</option>
                {sectorOptions.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['ETFs', String(rows.length), 'text-slate-100'],
          ['Profitable', `${wins} (${rows.length ? Math.round((wins / rows.length) * 100) : 0}%)`, 'text-emerald-400'],
          ['Losing', String(rows.filter((r) => r.q.gain < 0).length), 'text-rose-400'],
          ['Average return', pct(avg), tone(avg)],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="text-xs text-slate-500">{k}</div>
            <div className={`mt-1 text-lg font-semibold ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Entry = close before the quarter starts, exit = close of its last trading day{inProgress ? ' (this quarter is still in progress, so exit is the latest close)' : ''}. Days to +X%, Supertrend and RSI (14; Bullish at 50 or above, Bearish below) are measured from the exit close, as on the single-ETF view.
        {' '}VO is the Volume Oscillator (EMA 5 − EMA 10 of volume, as % of EMA 10) on the exit day: ▲ above the limit is a volume surge, ▼ below the negative limit a dry-up. Click an ETF to see how its price has reacted to past VO breaches.
        {state.failed > 0 && ` ${state.failed} ETF(s) skipped (no usable history).`}
      </p>
      <VoLimitPicker />

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th className="px-2 py-2 sm:px-3">{sortBtn('sym', 'ETF', false)}</th>
              <th className="px-2 py-2 sm:px-3">{sortBtn('sec', 'Sector', false)}</th>
              <th className="px-2 py-2 sm:px-3">Entry</th>
              <th className="px-2 py-2 sm:px-3">Exit</th>
              <th className="px-2 py-2 text-right sm:px-3">Gain / loss (₹)</th>
              <th className="px-2 py-2 text-right sm:px-3">{sortBtn('ret', 'Return')}</th>
              <th className="px-2 py-2 sm:px-3">{sortBtn('st', 'Supertrend (Daily)')}</th>
              <th className="px-2 py-2 sm:px-3">{sortBtn('rsi', 'RSI (Daily, 14)')}</th>
              <th className="px-2 py-2 text-right sm:px-3">{sortBtn('vo', 'VO (5/10)')}</th>
              {TARGETS.map((t) => (
                <th key={t} className="px-2 py-2 text-right sm:px-3">Days to +{t}%</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ etf, q }) => (
              <tr key={etf.symbol} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                <td className="sticky left-0 bg-slate-950 px-2 py-1.5 text-slate-100 sm:px-3" ><button type="button" onClick={() => onOpenEtf(etf.symbol)} title={`${etf.name}: open all quarters for ${etf.symbol}`} className="font-medium text-emerald-300 underline-offset-2 hover:underline">{starred(etf.symbol) && <span className="mr-1 text-amber-400">★</span>}{etf.symbol}</button></td>
                <td className="px-2 py-1.5 text-slate-300 sm:px-3" title={sectors?.get(etf.symbol)?.index}>{sectors?.get(etf.symbol)?.sector ?? '–'}</td>
                <td className="px-2 py-1.5 text-slate-400 sm:px-3"><HoverTip text={navTitle(q.entry, q.entryNav)}>{q.entryDate} · {inr(q.entry)}</HoverTip></td>
                <td className="px-2 py-1.5 text-slate-400 sm:px-3"><HoverTip text={navTitle(q.exit, q.exitNav)}>{q.exitDate} · {inr(q.exit)}</HoverTip></td>
                <td className={`px-2 py-1.5 text-right sm:px-3 ${tone(q.gain)}`}>{signed(q.gain)}</td>
                <td className={`px-2 py-1.5 text-right font-medium sm:px-3 ${tone(q.pct)}`}>{pct(q.pct)}</td>
                <td className="px-2 py-1.5 sm:px-3">
                  {q.trend ? (
                    <span className={`rounded px-1.5 py-0.5 font-medium ${q.trend.bull ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                      {q.trend.bull ? 'Bullish' : 'Bearish'} <span className="font-normal opacity-70">· ST {inr(q.trend.value)} · {signed(stGap(q.exit, q.trend)!)}% from line</span>
                    </span>
                  ) : (
                    <span className="text-slate-600">–</span>
                  )}
                </td>
                <td className="px-2 py-1.5 sm:px-3"><RsiBadge rsi={q.rsi} /></td>
                <td className="px-2 py-1.5 text-right sm:px-3"><VoBadge vo={q.vo} /></td>
                {TARGETS.map((t) => (
                  <td key={t} className="px-2 py-1.5 text-right sm:px-3">{hitCell(q.hits[t])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
