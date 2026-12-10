import { useEffect, useMemo, useState } from 'react';
import { loadHistory, type HRow } from '../analysis/history';
import { VoBadge, VoBucketTable, VoReactionPanel, VoMultiPanel } from './VoPanels';
import { inr } from '../format';
import { RSI_MIN, runStRsiFlip, TARGETS, type FlipSignal, type Reach } from './stRsiFlip';
import { STARRED, useEtfList } from './etfList';
import { useSectors } from './sector';
import PoolSim from './PoolSim';

interface Row extends FlipSignal {
  symbol: string;
}
type State = { s: 'loading'; done: number; total: number } | { s: 'error'; message: string } | { s: 'done'; rows: Row[]; etfs: number; failed: string[]; data: { symbol: string; rows: HRow[] }[] };

const cell = (r: Reach | null) =>
  r ? (
    <span className="text-emerald-400">
      {r.tradingDays}d <span className="text-slate-500">({r.calendarDays} cal)</span>
    </span>
  ) : (
    <span className="text-slate-600">not reached</span>
  );

/** EMA 9/26 cross + RSI strategy run over every starred ETF; one row per (date, ETF) signal. */
export default function StarredFlip() {
  const etfs = useEtfList();
  const sectors = useSectors();
  const [state, setState] = useState<State>({ s: 'loading', done: 0, total: 0 });
  const [newestFirst, setNewestFirst] = useState(true);
  const [only, setOnly] = useState('');
  const [view, setView] = useState<'signals' | 'results'>('signals');
  const [resultsOpened, setResultsOpened] = useState(false);

  const starred = useMemo(() => etfs.filter((e) => STARRED.has(e.symbol)).map((e) => e.symbol), [etfs]);
  const key = starred.join(',');

  useEffect(() => {
    if (!starred.length) return;
    let live = true;
    setState({ s: 'loading', done: 0, total: starred.length });
    (async () => {
      const rows: Row[] = [];
      const data: { symbol: string; rows: HRow[] }[] = [];
      const failed: string[] = [];
      let done = 0;
      await Promise.all(
        starred.map(async (symbol) => {
          try {
            const h = await loadHistory(symbol);
            data.push({ symbol, rows: h });
            for (const sig of runStRsiFlip(h).signals) rows.push({ ...sig, symbol });
          } catch {
            failed.push(symbol);
          }
          if (live) setState({ s: 'loading', done: ++done, total: starred.length });
        }),
      );
      if (live) setState({ s: 'done', rows, etfs: starred.length - failed.length, failed, data });
    })().catch((e) => live && setState({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const rows = useMemo(() => {
    if (state.s !== 'done') return [];
    const r = state.rows.filter((x) => !only || x.symbol === only);
    r.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : newestFirst ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
    return r;
  }, [state, newestFirst, only]);

  const summary = useMemo(
    () =>
      TARGETS.map((t) => {
        const d = rows.map((x) => x.reach[t]?.tradingDays).filter((v): v is number => v != null).sort((a, b) => a - b);
        const n = d.length;
        return { t, n, rate: rows.length ? (n / rows.length) * 100 : 0, avg: n ? d.reduce((a, b) => a + b, 0) / n : 0, med: n ? (n % 2 ? d[(n - 1) / 2] : (d[n / 2 - 1] + d[n / 2]) / 2) : 0 };
      }),
    [rows],
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">Starred ETFs · EMA 9/26 Cross + RSI</h2>
        <p className="mt-2 text-sm text-slate-400">
          Runs the strategy on every ★ ETF: daily EMA 9 crosses above EMA 26 while daily RSI (14) is above {RSI_MIN}. Entry is that day&apos;s close; then days until a daily high reaches +2%, +3%, +4% and +5%.
        </p>
      </section>

      <div role="group" aria-label="Starred ETFs view" className="inline-flex rounded-full border border-slate-700 p-0.5">
        {([['signals', 'Signals'], ['results', 'Results']] as const).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              if (v === 'results') setResultsOpened(true);
              setView(v);
            }}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${view === v ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {resultsOpened && (
        <div hidden={view !== 'results'}>
          <PoolSim />
        </div>
      )}

      <div hidden={view !== 'signals'} className="space-y-4">
      {state.s === 'loading' && <p className="text-sm text-slate-400">Running… {state.done}/{state.total} ETFs</p>}
      {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

      {state.s === 'done' && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor="only" className="text-slate-400">ETF</label>
            <select id="only" value={only} onChange={(e) => setOnly(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500 sm:px-3">
              <option value="">All {state.etfs} starred ETFs</option>
              {[...new Set(state.rows.map((r) => r.symbol))].sort().map((s) => (
                <option key={s} value={s}>★ {s}</option>
              ))}
            </select>
            <span className="text-xs text-slate-500">
              {rows.length} signals on {new Set(rows.map((r) => r.date)).size} dates
              {state.failed.length > 0 && ` · no history for ${state.failed.join(', ')}`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {summary.map((s) => (
              <div key={s.t} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-xs text-slate-500">+{s.t}% target</div>
                <div className="mt-1 text-lg font-semibold text-emerald-400">{s.n}/{rows.length} reached ({s.rate.toFixed(0)}%)</div>
                <div className="mt-1 text-xs text-slate-400">{s.n ? `avg ${s.avg.toFixed(1)}d · median ${s.med}d` : 'never reached'}</div>
              </div>
            ))}
          </div>

          <VoBucketTable
            title={<>Signals by Volume Oscillator <span className="font-normal text-slate-500">· {only || 'all starred ETFs'}</span></>}
            items={rows.map((x) => ({ vo: x.vo, ret: x.fwd10, hit: x.reach[2] != null }))}
            retLabel="10-day return"
            hitLabel="Reached +2%"
            note="“10-day return” is close-to-close, 10 trading days after the signal. Pick one ETF above to see that ETF alone."
          />
          {only && state.data.find((d) => d.symbol === only) ? (
            <VoReactionPanel rows={state.data.find((d) => d.symbol === only)!.rows} symbol={only} />
          ) : (
            <VoMultiPanel data={state.data} />
          )}

          <p className="text-xs text-slate-500">“not reached” means the daily high never got that far before the data ends (recent signals may still get there).</p>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full whitespace-nowrap text-xs sm:text-sm">
              <thead className="bg-slate-900 text-left text-xs text-slate-400">
                <tr>
                  <th className="px-2 py-2 sm:px-3">
                    <button type="button" onClick={() => setNewestFirst(!newestFirst)} className="hover:text-slate-100">Signal date {newestFirst ? '↓' : '↑'}</button>
                  </th>
                  <th className="px-2 py-2 sm:px-3">ETF</th>
                  <th className="px-2 py-2 sm:px-3">Sector</th>
                  <th className="px-2 py-2 text-right sm:px-3">Close</th>
                  <th className="px-2 py-2 text-right sm:px-3">RSI</th>
                  <th className="px-2 py-2 text-right sm:px-3">VO (5/10)</th>
                  {TARGETS.map((t) => (
                    <th key={t} className="px-2 py-2 text-right sm:px-3">Days to +{t}%</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.date}-${r.symbol}`} className={`border-t hover:bg-slate-900/50 ${i > 0 && rows[i - 1].date !== r.date ? 'border-slate-600' : 'border-slate-800/70'}`}>
                    <td className="px-2 py-1.5 text-slate-100 sm:px-3">{r.date}</td>
                    <td className="px-2 py-1.5 font-medium text-emerald-300 sm:px-3"><span className="mr-1 text-amber-400">★</span>{r.symbol}</td>
                    <td className="px-2 py-1.5 text-slate-400 sm:px-3">{sectors?.get(r.symbol)?.sector ?? '–'}</td>
                    <td className="px-2 py-1.5 text-right text-slate-300 sm:px-3">{inr(r.price)}</td>
                    <td className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{r.rsi.toFixed(1)}</td>
                    <td className="px-2 py-1.5 text-right sm:px-3"><VoBadge vo={r.vo} /></td>
                    {TARGETS.map((t) => (
                      <td key={t} className="px-2 py-1.5 text-right sm:px-3">{cell(r.reach[t])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </div>
    </div>
  );
}
