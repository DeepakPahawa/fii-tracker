import { useState } from 'react';
import { loadHistory } from '../analysis/history';
import { inr, pct, signed } from '../format';
import { HORIZONS, RSI_MIN, runStRsiFlip, type After, type FlipOutcome } from './stRsiFlip';
import { tone } from './cells';
import EtfSelect from './EtfSelect';

type Run = { state: 'idle' } | { state: 'running' } | { state: 'error'; message: string } | { state: 'done'; symbol: string; from: string; to: string; out: FlipOutcome };

const cell = (a: After | null) =>
  a ? (
    <span className={tone(a.diff)}>
      {signed(a.diff)} <span className="opacity-70">({pct(a.pct)})</span>
      <span className="ml-1 text-slate-500">{inr(a.price)}</span>
    </span>
  ) : (
    <span className="text-slate-600">pending</span>
  );

export default function FlipStrategy() {
  const [symbol, setSymbol] = useState('PSUBNKBEES');
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const [newestFirst, setNewestFirst] = useState(true);

  const execute = async () => {
    setRun({ state: 'running' });
    try {
      const rows = await loadHistory(symbol);
      setRun({ state: 'done', symbol, from: rows[0].d, to: rows[rows.length - 1].d, out: runStRsiFlip(rows) });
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
          <li>Entry is that day&apos;s close; compare the close 5, 15, 20 and 30 trading days later.</li>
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
            {run.symbol} · data {run.from} → {run.to} · {run.out.signals.length} signals. Difference = close N trading days after the signal − signal-day close (₹ per unit, then %). “pending” means the data ends before that many trading days have passed; pending signals are left out of the stats.
          </p>
          {run.out.signals.length === 0 ? (
            <p className="text-sm text-slate-400">No signals in this ETF&apos;s history.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {run.out.summary.map((s) => (
                  <div key={s.horizon} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="text-xs text-slate-500">After {s.horizon} trading days · {s.count} signals</div>
                    <div className={`mt-1 text-lg font-semibold ${tone(s.avgPct)}`}>avg {pct(s.avgPct)}</div>
                    <div className="mt-1 text-xs text-slate-400">
                      Up {s.wins}/{s.count} ({s.winRate.toFixed(0)}%) · best {pct(s.best, 1)} · worst {pct(s.worst, 1)}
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
                      {HORIZONS.map((h) => (
                        <th key={h} className="px-2 py-2 text-right sm:px-3">After {h} days</th>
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
                        {HORIZONS.map((h) => (
                          <td key={h} className="px-2 py-1.5 text-right sm:px-3">{cell(s.after[h])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
