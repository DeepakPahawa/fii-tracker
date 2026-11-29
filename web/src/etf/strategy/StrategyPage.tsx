import { useMemo, useState } from 'react';
import { ETF_UNIVERSE } from '../universe';
import { loadHistory } from '../analysis/history';
import { inr } from '../format';
import { runEtfMomentumStrategy, TARGETS, type Hit, type StrategyOutcome } from './momentum';

type Run = { state: 'idle' } | { state: 'running' } | { state: 'error'; message: string } | { state: 'done'; symbol: string; from: string; to: string; out: StrategyOutcome | null };
const days = (n: number) => (Number.isFinite(n) ? n.toFixed(0) : '–');
const cell = (h: Hit | null) =>
  h ? (
    <span className="text-emerald-400">{h.tradingDays}d <span className="text-slate-500">({h.calendarDays} cal · {h.date})</span></span>
  ) : (
    <span className="text-slate-600">not reached</span>
  );

export default function StrategyPage() {
  const [symbol, setSymbol] = useState('PSUBNKBEES');
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [desc, setDesc] = useState(true);

  const execute = async () => {
    setRun({ state: 'running' });
    try {
      const rows = await loadHistory(symbol);
      setRun({ state: 'done', symbol, from: rows[0].d, to: rows[rows.length - 1].d, out: runEtfMomentumStrategy(rows) });
    } catch (e) {
      setRun({ state: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const list = useMemo(() => {
    if (run.state !== 'done' || !run.out) return [];
    const q = [...run.out.quarters];
    q.sort((a, b) => a.startMonth.localeCompare(b.startMonth));
    return desc ? q.reverse() : q;
  }, [run, desc]);

  return (
    <div className="min-h-screen bg-slate-950 font-mono text-slate-200">
      <div className="mx-auto w-full max-w-[1100px] space-y-4 px-4 py-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100">Strategy Tester</h1>
            <p className="mt-0.5 text-sm text-slate-400">Run a strategy over an ETF&apos;s full daily history.</p>
          </div>
          <nav className="flex gap-4 text-sm">
            <a href="#/etf" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">← ETF Tracker</a>
            <a href="#/" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">FII Tracker</a>
          </nav>
        </header>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="text-lg font-semibold text-slate-100">ETF Momentum Strategy</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-400">
            <li>Scan the ETF&apos;s entire daily history.</li>
            <li>A quarter is any 3 consecutive months (Sep–Nov, Aug–Oct, …), so 12 overlapping quarters a year.</li>
            <li>Buy at the close of the last trading day before the quarter&apos;s first month. There is no exit rule.</li>
            <li>Measure how long the ETF then takes to make +10%, +15% and +20% from that entry.</li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-400" htmlFor="etf">ETF</label>
            <select
              id="etf"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
            >
              {ETF_UNIVERSE.map((e) => (
                <option key={e.symbol} value={e.symbol}>{e.symbol} · {e.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void execute()}
              disabled={run.state === 'running'}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {run.state === 'running' ? 'Running…' : 'Run strategy'}
            </button>
          </div>
        </section>

        {run.state === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{run.message}</p>}

        {run.state === 'done' && !run.out && <p className="text-sm text-slate-400">Not enough history in {run.symbol} to form a full quarter.</p>}

        {run.state === 'done' && run.out && (
          <>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Target</th>
                    <th className="px-3 py-2 text-right">Quarters reached</th>
                    <th className="px-3 py-2 text-right">Avg trading days</th>
                    <th className="px-3 py-2 text-right">Median trading days</th>
                    <th className="px-3 py-2 text-right">Avg calendar days</th>
                  </tr>
                </thead>
                <tbody>
                  {run.out.stats.map((t) => (
                    <tr key={t.target} className="border-t border-slate-800/70">
                      <td className="px-3 py-1.5 font-semibold text-slate-100">+{t.target}%</td>
                      <td className="px-3 py-1.5 text-right">{t.reached} / {run.out!.quarters.length} ({t.hitRate.toFixed(0)}%)</td>
                      <td className="px-3 py-1.5 text-right">{days(t.avgTradingDays)}</td>
                      <td className="px-3 py-1.5 text-right">{days(t.medianTradingDays)}</td>
                      <td className="px-3 py-1.5 text-right">{days(t.avgCalendarDays)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">
              {run.symbol} · data {run.from} → {run.to}. Entry is the close before the quarter starts; a target counts as hit on the first day whose high reaches it, searched through the end of the data (no exit). Days are counted from the entry date.
            </p>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className="px-3 py-2"><button type="button" onClick={() => setDesc(!desc)} className="hover:text-slate-100">Quarter{desc ? ' ↓' : ' ↑'}</button></th>
                    <th className="px-3 py-2">Entry</th>
                    {TARGETS.map((t) => (
                      <th key={t} className="px-3 py-2">Time to +{t}%</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((q) => (
                    <tr key={q.startMonth} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className="whitespace-nowrap px-3 py-1.5 text-slate-100">{q.label}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-slate-400">{q.entryDate} · {inr(q.entry)}</td>
                      {TARGETS.map((t) => (
                        <td key={t} className="whitespace-nowrap px-3 py-1.5">{cell(q.hits[t])}</td>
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
