import { useState } from 'react';
import { loadHistory } from '../analysis/history';
import { inr } from '../format';
import { RSI_MIN, runStRsiFlip, TARGETS, type FlipOutcome, type Reach } from './stRsiFlip';
import EtfSelect from './EtfSelect';
import type { HRow } from '../analysis/history';
import { VoBadge, VoBucketTable, VoReactionPanel } from './VoPanels';

type Run = { state: 'idle' } | { state: 'running' } | { state: 'error'; message: string } | { state: 'done'; symbol: string; from: string; to: string; out: FlipOutcome; rows: HRow[] };

const cell = (r: Reach | null) =>
  r ? (
    <span className="text-emerald-400">
      {r.tradingDays}d <span className="text-slate-500">({r.calendarDays} cal)</span>
    </span>
  ) : (
    <span className="text-slate-600">not reached</span>
  );

export default function FlipStrategy() {
  const [symbol, setSymbol] = useState('PSUBNKBEES');
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [newestFirst, setNewestFirst] = useState(true);

  const execute = async () => {
    setRun({ state: 'running' });
    try {
      const rows = await loadHistory(symbol);
      setRun({ state: 'done', symbol, from: rows[0].d, to: rows[rows.length - 1].d, out: runStRsiFlip(rows), rows });
    } catch (e) {
      setRun({ state: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const signals = run.state === 'done' ? (newestFirst ? [...run.out.signals].reverse() : run.out.signals) : [];

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">EMA 9/26 Cross + RSI Strategy</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-400">
          <li>Daily EMA 9, EMA 26 and RSI (14).</li>
          <li>Signal: EMA 9 crosses above EMA 26 on a day when RSI is above {RSI_MIN}.</li>
          <li>Entry is that day&apos;s close; measure how long the price takes to reach +2%, +3%, +4% and +5% above it.</li>
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm text-slate-400" htmlFor="flip-etf">ETF</label>
          <EtfSelect id="flip-etf" value={symbol} onChange={setSymbol} />
          <button type="button" onClick={() => void execute()} disabled={run.state === 'running'} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
            {run.state === 'running' ? 'Running…' : 'Run strategy'}
          </button>
        </div>
      </section>

      {run.state === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{run.message}</p>}

      {run.state === 'done' && (
        <>
          <p className="text-xs text-slate-500">
            {run.symbol} · data {run.from} → {run.to} · {run.out.signals.length} signals. “Days to +X%” counts trading days from the signal until a daily high first reaches X% above the signal-day close, searching to the end of the data (“not reached” = never, so far). Hit-rate and timing stats use all signals; the days shown are among those that reached the target.</p>
          {run.out.signals.length === 0 ? (
            <p className="text-sm text-slate-400">No signals in this ETF&apos;s history.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {run.out.summary.map((s) => (
                  <div key={s.target} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-xs text-slate-500">+{s.target}% target</div>
                    <div className="mt-1 text-lg font-semibold text-emerald-400">{s.hit}/{s.count} reached ({s.hitRate.toFixed(0)}%)</div>
                    <div className="mt-1 text-xs text-slate-400">
                      {s.hit ? `avg ${s.avgDays.toFixed(1)}d · median ${s.medianDays}d · fastest ${s.fastest}d · slowest ${s.slowest}d` : 'never reached'}
                    </div>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400">
                    <tr>
                      <th className="px-2 py-2 sm:px-3">
                        <button type="button" onClick={() => setNewestFirst(!newestFirst)} className="hover:text-slate-100">Signal date {newestFirst ? '↓' : '↑'}</button>
                      </th>
                      <th className="px-2 py-2 text-right sm:px-3">Close</th>
                      <th className="px-2 py-2 text-right sm:px-3">EMA 9</th>
                      <th className="px-2 py-2 text-right sm:px-3">EMA 26</th>
                      <th className="px-2 py-2 text-right sm:px-3">RSI</th>
                      <th className="px-2 py-2 text-right sm:px-3">VO (5/10)</th>
                      {TARGETS.map((t) => (
                        <th key={t} className="px-2 py-2 text-right sm:px-3">Days to +{t}%</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {signals.map((s) => (
                      <tr key={s.date} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                        <td className="px-2 py-1.5 text-slate-100 sm:px-3">{s.date}</td>
                        <td className="px-2 py-1.5 text-right text-slate-300 sm:px-3">{inr(s.price)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{inr(s.ema9)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{inr(s.ema26)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{s.rsi.toFixed(1)}</td>
                        <td className="px-2 py-1.5 text-right sm:px-3"><VoBadge vo={s.vo} /></td>
                        {TARGETS.map((t) => (
                          <td key={t} className="px-2 py-1.5 text-right sm:px-3">{cell(s.reach[t])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <VoBucketTable
                title={<>Signals by Volume Oscillator <span className="font-normal text-slate-500">· {run.symbol}</span></>}
                items={run.out.signals.map((x) => ({ vo: x.vo, ret: x.fwd10, hit: x.reach[2] != null }))}
                retLabel="10-day return"
                hitLabel="Reached +2%"
                note="“10-day return” is close-to-close, 10 trading days after the signal."
              />
            </>
          )}
          <VoReactionPanel rows={run.rows} symbol={run.symbol} />
        </>
      )}
    </div>
  );
}
