import { useEffect, useMemo, useState } from 'react';
import { loadHistory } from '../analysis/history';
import { inr, pct } from '../format';
import { STARRED, useEtfList } from './etfList';
import { DEFAULT_EXCLUDED, isDefaultExcluded, DEFAULT_SLOTS, slotPct, NO_FILTERS, VOL_DAYS, applyFilters, collectSignals, simulate, type SimResult, type SymbolData } from './poolEngine';
import { Pills, tone } from './cells';
import { MONTH_MODES, barsOf, keepByMonth, monthModeRule, type MonthMode } from './bullishMonths';
import SlotPicker from './SlotPicker';

type State = { s: 'loading'; done: number; total: number } | { s: 'error'; message: string } | { s: 'done'; data: SymbolData[]; failed: string[] };

/** Highest target first on every screen. */
const TARGETS = [4, 3, 2];
const rupee = (n: number) => `₹${inr(n, 0)}`;

/** Volume strategy: EMA 9/26 cross + RSI > 50 + signal-day volume well above its recent average. Results at +2 / +3 / +4% for every ETF and for all ETFs in one pool. */
export default function VolumePage() {
  const etfs = useEtfList();
  const [state, setState] = useState<State>({ s: 'loading', done: 0, total: 0 });
  const [capital, setCapital] = useState(1_000_000);
  const [volMin, setVolMin] = useState(1.5);
  const [slots, setSlots] = useState(DEFAULT_SLOTS);
  const [excluded, setExcluded] = useState<Set<string>>(new Set(DEFAULT_EXCLUDED));
  const [monthMode, setMonthMode] = useState<MonthMode>('all');

  const starred = useMemo(() => etfs.filter((e) => STARRED.has(e.symbol)).map((e) => e.symbol), [etfs]);
  const key = starred.join(',');

  useEffect(() => {
    if (!starred.length) return;
    let live = true;
    setState({ s: 'loading', done: 0, total: starred.length });
    (async () => {
      const data: SymbolData[] = [];
      const failed: string[] = [];
      let done = 0;
      await Promise.all(
        starred.map(async (symbol) => {
          try {
            data.push({ symbol, rows: await loadHistory(symbol) });
          } catch {
            failed.push(symbol);
          }
          if (live) setState({ s: 'loading', done: ++done, total: starred.length });
        }),
      );
      if (live) setState({ s: 'done', data, failed });
    })().catch((e) => live && setState({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const cap = capital > 0 ? capital : 1_000_000;
  const toggle = (s: string) => setExcluded((p) => { const n = new Set(p); if (n.has(s)) n.delete(s); else n.add(s); return n; });

  const model = useMemo(() => {
    if (state.s !== 'done') return null;
    const all = keepByMonth(collectSignals(state.data.filter((d) => !excluded.has(d.symbol)), state.data), barsOf(state.data), monthMode);
    const vol = applyFilters(all, { ...NO_FILTERS, volume: true }, volMin);
    const symbols = [...new Set(all.map((x) => x.symbol))].sort();
    return {
      all,
      vol,
      together: TARGETS.map((t) => ({ t, base: simulate(all, 'hold', cap, t, slots), vol: simulate(vol, 'hold', cap, t, slots) })),
      each: symbols.map((symbol) => {
        const mine = vol.filter((x) => x.symbol === symbol);
        return { symbol, signals: all.filter((x) => x.symbol === symbol).length, kept: mine.length, byTarget: TARGETS.map((t) => simulate(mine, 'hold', cap, t, slots)) };
      }),
    };
  }, [state, excluded, volMin, cap, slots, monthMode]);

  const th = 'px-2 py-2 sm:px-3';
  const td = 'px-2 py-1.5 sm:px-3';
  const numInput = 'w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent';

  const cells = (x: SimResult) =>
    x.taken ? (
      <>
        <td className={`${td} text-right text-slate-300`}>{x.taken}{x.open ? <span className="text-slate-500"> · {x.open} open</span> : ''}</td>
        <td className={`${td} text-right text-slate-400`}>{x.avgDays.toFixed(1)}</td>
        <td className={`${td} text-right font-medium text-slate-100`}>{rupee(x.final)}</td>
        <td className={`${td} text-right font-medium ${tone(x.cagr)}`}>{pct(x.cagr, 1)}</td>
      </>
    ) : (
      <td colSpan={4} className={`${td} text-center text-slate-600`}>no trades</td>
    );

  return (
    <div className="space-y-4 text-slate-200">

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-400">
            <li>Signal: daily EMA 9 crosses above EMA 26 while RSI(14) is above 50, as in the Starred ETFs tab.</li>
            <li>Volume filter: the signal day&apos;s volume must be at least {volMin}× the average of the previous {VOL_DAYS} days. A signal on a zero-volume day, or with mostly missing volume around it, is dropped.</li>
            <li>Buy at that day&apos;s close; sell the day the daily high reaches the target (+4%, +3% or +2%). A trade that never gets there stays open at cost. No stop-loss.</li>
            <li><b className="text-slate-300">All ETFs together</b> share one pool split into {slots} equal slots of {slotPct(slots)}: a trade takes one free slot&apos;s whole money and its sale (profit included) goes back to that slot, so at most {slots} trades are open at once and a signal that comes while every slot is in a trade is skipped. <b className="text-slate-300">Each ETF</b> is run alone with its own starting pool, using the same rules.</li>
            <li>{monthModeRule(monthMode)}</li>
            <li>No brokerage, tax or slippage. A backtest, not investment advice.</li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor="vcap" className="text-slate-400">Starting pool ₹</label>
            <input id="vcap" type="number" min={1000} step={100000} value={capital} onChange={(e) => setCapital(Number(e.target.value))} className={numInput} />
            <span className="text-slate-400">Volume at least</span>
            <div role="group" aria-label="Volume multiple" className="inline-flex rounded-full border border-slate-700 p-0.5">
              {[1, 1.5, 2].map((m) => (
                <button key={m} type="button" aria-pressed={volMin === m} onClick={() => setVolMin(m)} className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${volMin === m ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}>{m}×</button>
              ))}
            </div>
            <span className="text-slate-500">its {VOL_DAYS}-day average</span>
          </div>
          <div className="mt-3">
            <SlotPicker value={slots} onChange={setSlots} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-slate-400">Months to trade</span>
            <Pills label="Months to trade" value={monthMode} options={MONTH_MODES} onChange={setMonthMode} />
          </div>
        </section>

        {state.s === 'done' && (
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-400">Exclude ETFs</span>
              <button type="button" aria-pressed={isDefaultExcluded(excluded)} onClick={() => setExcluded(new Set(DEFAULT_EXCLUDED))} className={`rounded-full border px-3 py-1 transition-colors ${isDefaultExcluded(excluded) ? 'chip-on border-transparent' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>Reset: drop the {DEFAULT_EXCLUDED.length} default ETFs</button>
              <button type="button" aria-pressed={excluded.size === 0} onClick={() => setExcluded(new Set())} className={`rounded-full border px-3 py-1 transition-colors ${excluded.size === 0 ? 'chip-on border-transparent' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>Include all ETFs</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {state.data.map((d) => d.symbol).sort().map((s) => (
                <button key={s} type="button" aria-pressed={excluded.has(s)} onClick={() => toggle(s)} className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${excluded.has(s) ? 'border-rose-500/50 bg-rose-500/15 text-rose-300 line-through' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>{s}</button>
              ))}
            </div>
          </section>
        )}

        {state.s === 'loading' && <p className="text-sm text-slate-400">Loading… {state.done}/{state.total} ETFs</p>}
        {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

        {state.s === 'done' && model && (
          <>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-100">All ETFs together <span className="font-normal text-slate-500">· one shared pool · {model.vol.length} of {model.all.length} signals pass the volume filter</span></h2>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400">
                    <tr>
                      <th className={th}>Target</th>
                      <th className={th}>Strategy</th>
                      <th className={`${th} text-right`}>Signals</th>
                      <th className={`${th} text-right`}>Trades</th>
                      <th className={`${th} text-right`}>At target</th>
                      <th className={`${th} text-right`}>Still open</th>
                      <th className={`${th} text-right`}>Skipped</th>
                      <th className={`${th} text-right`}>Final pool</th>
                      <th className={`${th} text-right`}>Total gain</th>
                      <th className={`${th} text-right`}>CAGR</th>
                      <th className={`${th} text-right`}>Worst drawdown</th>
                      <th className={`${th} text-right`}>Avg / max days held</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.together.flatMap(({ t, base, vol }) =>
                      ([['EMA + RSI only', base, model.all.length, false], [`+ Volume ≥ ${volMin}×`, vol, model.vol.length, true]] as const).map(([label, x, n, hi]) => (
                        <tr key={`${t}-${label}`} className={`border-t border-slate-800/70 hover:bg-slate-900/50 ${hi ? 'bg-emerald-500/10' : ''}`}>
                          <td className={`${td} font-medium text-slate-100`}>+{t}%</td>
                          <td className={`${td} ${hi ? 'text-emerald-300' : 'text-slate-400'}`}>{label}</td>
                          <td className={`${td} text-right text-slate-300`}>{n}</td>
                          <td className={`${td} text-right text-slate-300`}>{x.taken}</td>
                          <td className={`${td} text-right text-emerald-400`}>{x.targets}</td>
                          <td className={`${td} text-right text-slate-300`}>{x.open}</td>
                          <td className={`${td} text-right text-slate-400`}>{x.skipped}</td>
                          <td className={`${td} text-right font-medium text-slate-100`}>{rupee(x.final)}</td>
                          <td className={`${td} text-right ${tone(x.totalPct)}`}>{pct(x.totalPct, 1)}</td>
                          <td className={`${td} text-right font-medium ${tone(x.cagr)}`}>{pct(x.cagr, 1)}</td>
                          <td className={`${td} text-right ${tone(x.maxDrawdown)}`}>{pct(x.maxDrawdown, 1)}</td>
                          <td className={`${td} text-right text-slate-400`}>{x.avgDays.toFixed(1)} / {x.maxDays}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500">CAGR runs from each row&apos;s first buy to the last day of data, so a filter that drops the early signals starts later. Open trades are counted at cost, and drawdown values them at each day&apos;s close.</p>
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-100">Each ETF on its own <span className="font-normal text-slate-500">· volume-filtered signals only · {rupee(cap)} per ETF</span></h2>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400">
                    <tr>
                      <th className={th} rowSpan={2}>ETF</th>
                      <th className={`${th} text-right`} rowSpan={2}>Signals passing</th>
                      {TARGETS.map((t) => (
                        <th key={t} colSpan={4} className={`${th} border-l border-slate-800 text-center text-slate-200`}>+{t}% target</th>
                      ))}
                    </tr>
                    <tr>
                      {TARGETS.map((t) => ['Trades', 'Avg days', 'Final pool', 'CAGR'].map((h, i) => (
                        <th key={`${t}-${h}`} className={`${th} text-right ${i === 0 ? 'border-l border-slate-800' : ''}`}>{h}</th>
                      )))}
                    </tr>
                  </thead>
                  <tbody>
                    {model.each.map((e) => (
                      <tr key={e.symbol} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                        <td className={`${td} font-medium text-emerald-300`}><span className="mr-1 text-amber-400">★</span>{e.symbol}</td>
                        <td className={`${td} text-right text-slate-300`}>{e.kept} <span className="text-slate-500">of {e.signals}</span></td>
                        {e.byTarget.map((x, i) => <FragCells key={TARGETS[i]}>{cells(x)}</FragCells>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500">
                “Trades” counts buys; “open” trades never reached the target and sit at cost. AUTOBEES has no volume for most of 2022–2025 and ITBEES for part of 2020–2025, so their signals are mostly dropped by the volume filter.
                {state.failed.length > 0 && ` No history for ${state.failed.join(', ')}.`}
              </p>
            </section>

          </>
        )}
    </div>
  );
}

/** Keeps the first cell of each target group visually separated. */
function FragCells({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
