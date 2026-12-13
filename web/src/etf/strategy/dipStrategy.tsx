// ★ Starred ETFs · 3% down + EMA + RSI: buy after a fall of 8% to 15% from the peak inside a daily EMA 50 > EMA 200 uptrend
// whose peak had RSI(14) above 50. One fall level is picked for the Signals table and Results; the "by fall level" table puts
// every level side by side. All figures are worked out from the loaded data.
import { useMemo, useState } from 'react';
import type { HRow } from '../analysis/history';
import { inr, pct } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { DIP_TARGETS, FALLS, RSI_MIN, TREND, dipSummary, runDip, type DipSignal, type Fall } from './dipTrend';

/** Every fall level over all ★ ETFs: signals and, for each target, hits, average and median trading days. */
function ByFall({ data, fall, onPick }: { data: { symbol: string; rows: HRow[] }[]; fall: Fall; onPick: (f: Fall) => void }) {
  const rows = useMemo(() => FALLS.map((f) => {
    const sigs = data.flatMap((d) => runDip(d.rows, f).signals);
    return { f, n: sigs.length, sum: dipSummary(sigs) };
  }), [data]);
  const th = 'px-2 py-1.5 text-right sm:px-3';
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-200">Days to target by fall level</h3>
      <p className="text-xs text-slate-500">
        Every signal of every ★ ETF at each fall level, whatever the ETF picker says. Hit = signals that reached the target / all signals; Avg · Median = trading days from the signal close to the first daily high at the target, over the signals that reached it. Click a level to show its signals.
      </p>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th rowSpan={2} className="px-2 py-2 sm:px-3">Fall from peak</th>
              <th rowSpan={2} className="px-2 py-2 text-right sm:px-3">Signals</th>
              {DIP_TARGETS.map((t) => (
                <th key={t} colSpan={3} className="border-l border-slate-700 px-2 pt-2 text-center sm:px-3">+{t}%</th>
              ))}
            </tr>
            <tr>
              {DIP_TARGETS.map((t) => [
                <th key={`${t}h`} className={`${th} border-l border-slate-700`}>Hit</th>,
                <th key={`${t}a`} className={th}>Avg</th>,
                <th key={`${t}m`} className={th}>Median</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.f} onClick={() => onPick(r.f)} className={`cursor-pointer border-t border-slate-800/70 hover:bg-slate-900/50 ${r.f === fall ? 'bg-slate-900/70' : ''}`}>
                <td className="px-2 py-1.5 font-medium text-emerald-300 sm:px-3">−{r.f}%</td>
                <td className="px-2 py-1.5 text-right text-slate-300 sm:px-3">{r.n}</td>
                {r.sum.map((s) => [
                  <td key={`${s.target}h`} className="border-l border-slate-800 px-2 py-1.5 text-right text-slate-300 sm:px-3">{s.hit}/{s.count} <span className="text-slate-500">({s.hitRate.toFixed(0)}%)</span></td>,
                  <td key={`${s.target}a`} className="px-2 py-1.5 text-right text-emerald-400 sm:px-3">{s.hit ? `${s.avgDays.toFixed(1)}d` : '–'}</td>,
                  <td key={`${s.target}m`} className="px-2 py-1.5 text-right text-emerald-400 sm:px-3">{s.hit ? `${s.medianDays}d` : '–'}</td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** ★ Starred ETFs · 3% down + EMA + RSI. */
export default function StarredDip() {
  const [fall, setFall] = useState<Fall>(FALLS[0]);
  const strategy = useMemo<GroupStrategy<DipSignal>>(() => {
    const run = (rows: HRow[]) => runDip(rows, fall);
    return {
      name: '3% down + EMA + RSI',
      rule: (
        <>
          while daily EMA {TREND.fast} is above EMA {TREND.slow}, the peak is the highest close since EMA {TREND.fast} crossed above EMA {TREND.slow} on a day with daily RSI (14) above {RSI_MIN}. A signal is the first close at least {fall}% below that peak while EMA {TREND.fast} is still above EMA {TREND.slow}; the level fires again only after a new peak. Each fall level from {FALLS[0]}% to {FALLS[FALLS.length - 1]}% is its own set of signals.
        </>
      ),
      controls: (
        <div role="group" aria-label="Fall from peak" className="inline-flex flex-wrap rounded-full border border-slate-700 p-0.5">
          {FALLS.map((f) => (
            <button key={f} type="button" aria-pressed={fall === f} onClick={() => setFall(f)} className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${fall === f ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}>
              −{f}%
            </button>
          ))}
        </div>
      ),
      note: <>The fall level picked above sets the Signals table and the Results tab. RSI is checked at the peak, not on the signal day: after a fall this deep the day&apos;s own RSI is almost always below {RSI_MIN}.</>,
      run,
      targets: DIP_TARGETS,
      extra: (data) => <ByFall data={data} fall={fall} onPick={setFall} />,
      columns: [
        { head: 'Fall', title: 'Close against the peak close on the signal day', cell: (s) => <span className="text-rose-400">{pct(s.drop, 1)}</span> },
        { head: 'Peak', title: 'The peak close and its date', cell: (s) => <>{inr(s.peak)} <span className="text-slate-500">{s.peakDate}</span></> },
        { head: `EMA ${TREND.fast} / ${TREND.slow}`, title: 'Daily EMA 50 and EMA 200 on the signal day', cell: (s) => `${inr(s.ema9)} / ${inr(s.ema26)}` },
      ],
      pool: { engine: run, name: `−${fall}% dip in EMA ${TREND.fast}/${TREND.slow} uptrend`, title: '3% down + EMA + RSI', pair: TREND, target: 5 },
    };
  }, [fall]);
  return <StarredFlip strategy={strategy} />;
}
