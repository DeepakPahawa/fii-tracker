import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadHistory, type HRow } from '../analysis/history';
import { inr } from '../format';
import { RSI_MIN, runStRsiFlip, TARGETS, type FlipSignal, type Reach } from './stRsiFlip';
import { STARRED, useEtfList } from './etfList';
import { useSectors } from './sector';
import PoolSim, { type PoolSignal } from './PoolSim';
import type { EngineContext } from './poolEngine';
import { CLASSES, CLASS_TARGET, classify, className, type SmartClass } from './smartClass';

interface Row extends FlipSignal {
  symbol: string;
}
type Stat = { n: number; rate: number; min: number; avg: number; max: number };
type SortKey = { t: number; f: 'rate' | 'min' | 'avg' | 'max' } | null;

/** Hit count, hit rate and min / avg / max trading days to reach `t` over `rows`. */
function daysStat(rows: FlipSignal[], t: number): Stat {
  const d = rows.map((x) => reachOf(x, t)?.tradingDays).filter((v): v is number => v != null);
  const n = d.length;
  return { n, rate: rows.length ? (n / rows.length) * 100 : 0, min: n ? Math.min(...d) : 0, avg: n ? d.reduce((a, b) => a + b, 0) / n : 0, max: n ? Math.max(...d) : 0 };
}

/** A signal's reach at any target: the reference signals hold +5% to +1%, a strategy with its own `targets` holds those. */
const reachOf = (s: FlipSignal, t: number): Reach | null => (s.reach as Record<number, Reach | null>)[t] ?? null;

/** The reference entry with its default settings; the engine context is not used. */
const referenceRun = (rows: HRow[]) => runStRsiFlip(rows);

type State = { s: 'loading'; done: number; total: number } | { s: 'error'; message: string } | { s: 'done'; etfs: number; failed: string[]; data: { symbol: string; rows: HRow[] }[] };

const cell = (r: Reach | null) =>
  r ? (
    <span className="text-emerald-400">
      {r.tradingDays}d <span className="text-slate-500">({r.calendarDays} cal)</span>
    </span>
  ) : (
    <span className="text-slate-600">not reached</span>
  );

/** A different entry signal on the same page: its engine, header wording, extra signal-table columns and Results signal. */
export interface GroupStrategy<S extends FlipSignal = FlipSignal> {
  /** Strategy name in the header, after "Starred ETFs · ". */
  name: string;
  /** The entry rule, after "Runs the strategy on every ★ ETF: ". */
  rule: ReactNode;
  /** Extra lines under the rule (e.g. why the filters were chosen). A function gets the loaded data, so any figure in
   * the note is worked out from it, never typed in; it is shown once the data has loaded. */
  note?: ReactNode | ((data: { symbol: string; rows: HRow[] }[]) => ReactNode);
  /** Strategy options shown in the header card (e.g. a mode toggle). */
  controls?: ReactNode;
  /** `ctx` gives the ETF's symbol and every loaded ETF, for entry conditions that depend on them. */
  run: (rows: HRow[], ctx?: EngineContext) => { signals: S[] };
  /** Targets measured, highest first; TARGETS (+5% to +1%) when left out. The Results picker offers the same list. */
  targets?: readonly number[];
  /** A section of the Signals tab shown after the target cards, worked out from the loaded data. */
  extra?: (data: { symbol: string; rows: HRow[] }[]) => ReactNode;
  /** Indicator columns after RSI in the signal table. */
  columns: { head: string; title?: string; cell: (s: S) => ReactNode }[];
  pool: PoolSignal;
}

/** EMA 9/26 cross + RSI strategy run over every starred ETF; one row per (date, ETF) signal.
 * `smart`: the Smart page — also grades each ETF First / Second / Third Class by its max days to +5%.
 * `strategy`: another entry signal shown with the same tabs, tables and Results (see GroupStrategy). */
export default function StarredFlip({ smart = false, strategy: strat }: { smart?: boolean; strategy?: GroupStrategy<any> } = {}) {
  const strategy = strat as GroupStrategy | undefined;
  const etfs = useEtfList();
  const sectors = useSectors();
  const [state, setState] = useState<State>({ s: 'loading', done: 0, total: 0 });
  const [newestFirst, setNewestFirst] = useState(true);
  const [only, setOnly] = useState('');
  const [view, setView] = useState<'signals' | 'results'>('signals');
  const [resultsOpened, setResultsOpened] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>(null);

  const starred = useMemo(() => etfs.filter((e) => STARRED.has(e.symbol)).map((e) => e.symbol), [etfs]);
  const key = starred.join(',');

  useEffect(() => {
    if (!starred.length) return;
    let live = true;
    setState({ s: 'loading', done: 0, total: starred.length });
    (async () => {
      const data: { symbol: string; rows: HRow[] }[] = [];
      const failed: string[] = [];
      let done = 0;
      await Promise.all(
        starred.map(async (symbol) => {
          try {
            const h = await loadHistory(symbol);
            data.push({ symbol, rows: h });
          } catch {
            failed.push(symbol);
          }
          if (live) setState({ s: 'loading', done: ++done, total: starred.length });
        }),
      );
      if (live) setState({ s: 'done', etfs: starred.length - failed.length, failed, data });
    })().catch((e) => live && setState({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Signals come from the loaded data, so a new strategy (e.g. a mode toggle) recomputes them without reloading.
  const run = strategy?.run ?? referenceRun;
  const targets: readonly number[] = strategy?.targets ?? TARGETS;
  const rawExtra = strategy?.extra;
  const extra = useMemo(() => (rawExtra && state.s === 'done' ? rawExtra(state.data) : null), [rawExtra, state]);
  const signals = useMemo<Row[]>(() => (state.s === 'done' ? state.data.flatMap(({ symbol, rows: h }) => run(h, { symbol, all: state.data }).signals.map((sig) => ({ ...sig, symbol }))) : []), [state, run]);

  const grades = useMemo(() => (smart && state.s === 'done' ? classify(state.data) : null), [smart, state]);
  const rawNote = strategy?.note;
  const note = useMemo(() => (typeof rawNote === 'function' ? (state.s === 'done' ? rawNote(state.data) : null) : rawNote), [rawNote, state]);
  const clsCell = (sym: string) => {
    const c: SmartClass | undefined = grades?.get(sym)?.cls;
    return c ? <span className={c === 1 ? 'text-emerald-400' : c === 2 ? 'text-amber-300' : 'text-rose-400'}>{className(c)}</span> : '–';
  };

  const rows = useMemo(() => {
    if (state.s !== 'done') return [];
    const r = signals.filter((x) => !only || x.symbol === only);
    r.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : newestFirst ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
    return r;
  }, [state, signals, newestFirst, only]);

  const summary = useMemo(
    () =>
      targets.map((t) => {
        const d = rows.map((x) => reachOf(x, t)?.tradingDays).filter((v): v is number => v != null).sort((a, b) => a - b);
        const n = d.length;
        return { t, n, rate: rows.length ? (n / rows.length) * 100 : 0, min: n ? d[0] : 0, max: n ? d[n - 1] : 0, avg: n ? d.reduce((a, b) => a + b, 0) / n : 0, med: n ? (n % 2 ? d[(n - 1) / 2] : (d[n / 2 - 1] + d[n / 2]) / 2) : 0 };
      }),
    [rows, targets],
  );

  /** One row per ETF over all its signals: min / avg / max days to every target, to compare ETFs. */
  const byEtf = useMemo(() => {
    if (state.s !== 'done') return [];
    const groups = new Map<string, Row[]>();
    for (const r of signals) groups.set(r.symbol, [...(groups.get(r.symbol) ?? []), r]);
    const list = [...groups].map(([symbol, rs]) => ({ symbol, signals: rs.length, stats: Object.fromEntries(targets.map((t) => [t, daysStat(rs, t)])) as Record<number, Stat> }));
    list.sort((a, b) => {
      if (!sortBy) return a.symbol.localeCompare(b.symbol);
      const x = a.stats[sortBy.t], y = b.stats[sortBy.t];
      if (sortBy.f === 'rate') return y.rate - x.rate || a.symbol.localeCompare(b.symbol);
      // fewer days is better; ETFs that never hit go last
      if (!x.n || !y.n) return (x.n ? 0 : 1) - (y.n ? 0 : 1) || a.symbol.localeCompare(b.symbol);
      return x[sortBy.f] - y[sortBy.f] || a.symbol.localeCompare(b.symbol);
    });
    return list;
  }, [state, signals, sortBy, targets]);

  const sortHead = (t: number, f: 'rate' | 'min' | 'avg' | 'max', label: string) => {
    const on = sortBy?.t === t && sortBy.f === f;
    return (
      <th key={f} className={`px-2 py-1.5 text-right sm:px-3 ${f === 'rate' ? 'border-l border-slate-700' : ''}`}>
        <button type="button" aria-pressed={on} onClick={() => setSortBy(on ? null : { t, f })} className={on ? 'text-slate-100' : 'hover:text-slate-100'}>
          {label}{on ? (f === 'rate' ? ' ↓' : ' ↑') : ''}
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">Starred ETFs · {strategy?.name ?? (smart ? 'Smart' : 'EMA 9/26 Cross + RSI')}</h2>
        <p className="mt-2 text-sm text-slate-400">
          Runs the strategy on every ★ ETF: {strategy?.rule ?? <>daily EMA 9 crosses above EMA 26 while daily RSI (14) is above {RSI_MIN}.</>} Entry is that day&apos;s close; then days until a daily high reaches {targets.slice(0, -1).map((t) => `+${t}%`).join(', ')} and +{targets[targets.length - 1]}%.
          {smart && <> Each ETF is graded by the slowest of its signals to reach +{CLASS_TARGET}%: First Class ≤ 100 trading days, Second Class 101–200, Third Class 201+ (or never reached). Results sizes each trade by its class&apos;s share of the pool.</>}
        </p>
        {strategy?.controls && <div className="mt-3">{strategy.controls}</div>}
        {note && <div className="mt-2 text-xs text-slate-500">{note}</div>}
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
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${view === v ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {resultsOpened && (
        <div hidden={view !== 'results'}>
          <PoolSim smart={smart} signal={strategy?.pool && strategy.targets ? { targets: strategy.targets, ...strategy.pool } : strategy?.pool} />
        </div>
      )}

      <div hidden={view !== 'signals'} className="space-y-4">
      {state.s === 'loading' && <p className="text-sm text-slate-400">Running… {state.done}/{state.total} ETFs</p>}
      {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

      {state.s === 'done' && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label htmlFor="only" className="text-slate-400">ETF</label>
            <select id="only" value={only} onChange={(e) => setOnly(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent sm:px-3">
              <option value="">All {state.etfs} starred ETFs</option>
              {[...new Set(signals.map((r) => r.symbol))].sort().map((s) => (
                <option key={s} value={s}>★ {s}</option>
              ))}
            </select>
            <span className="text-xs text-slate-500">
              {rows.length} signals on {new Set(rows.map((r) => r.date)).size} dates
              {state.failed.length > 0 && ` · no history for ${state.failed.join(', ')}`}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {summary.map((s) => (
              <div key={s.t} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-xs text-slate-500">+{s.t}% target</div>
                <div className="mt-1 text-lg font-semibold text-emerald-400">{s.n}/{rows.length} reached ({s.rate.toFixed(0)}%)</div>
                <div className="mt-1 text-xs text-slate-400">{s.n ? `avg ${s.avg.toFixed(1)}d · median ${s.med}d` : 'never reached'}</div>
                {s.n > 0 && <div className="mt-0.5 text-xs text-slate-500">min {s.min}d · max {s.max}d</div>}
              </div>
            ))}
          </div>


          {extra}

          <p className="text-xs text-slate-500">“not reached” means the daily high never got that far before the data ends (recent signals may still get there).</p>

          {grades && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-200">Classes by max days to +{CLASS_TARGET}%</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {CLASSES.map((c) => {
                  const list = [...grades].filter(([, g]) => g.cls === c.id).sort((a, b) => (a[1].max ?? Infinity) - (b[1].max ?? Infinity) || a[0].localeCompare(b[0]));
                  return (
                    <div key={c.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                      <div className="text-xs text-slate-500">{c.range}</div>
                      <div className={`mt-1 text-lg font-semibold ${c.id === 1 ? 'text-emerald-400' : c.id === 2 ? 'text-amber-300' : 'text-rose-400'}`}>{c.name} · {list.length} ETFs</div>
                      <ul className="mt-2 space-y-0.5 text-xs">
                        {list.map(([sym, g]) => (
                          <li key={sym} className="flex justify-between gap-2">
                            <button type="button" onClick={() => setOnly(only === sym ? '' : sym)} className="text-emerald-300 hover:text-slate-100"><span className="mr-1 text-amber-400">★</span>{sym}</button>
                            <span className="text-slate-400">{g.max != null ? `max ${g.max}d` : 'never reached'} · {g.hits}/{g.signals} hit</span>
                          </li>
                        ))}
                        {!list.length && <li className="text-slate-600">–</li>}
                      </ul>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">Graded on each ETF&apos;s full history, so the grade uses hindsight: a backtest trade is sized by a class that later signals helped decide.</p>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-200">Days to target by ETF</h3>
            <p className="text-xs text-slate-500">
              Every signal of each ★ ETF, whatever the ETF picker says. Hit = signals that reached the target / all signals; Min · Avg · Max = trading days from the signal close to the first daily high at the target, over the signals that reached it. Click a column to sort (Hit: highest first; days: fewest first). Click an ETF to show only its signals below.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th rowSpan={2} className="px-2 py-2 sm:px-3">
                      <button type="button" aria-pressed={!sortBy} onClick={() => setSortBy(null)} className="hover:text-slate-100">ETF</button>
                    </th>
                    <th rowSpan={2} className="px-2 py-2 sm:px-3">Sector</th>
                    {smart && <th rowSpan={2} className="px-2 py-2 sm:px-3">Class</th>}
                    <th rowSpan={2} className="px-2 py-2 text-right sm:px-3">Signals</th>
                    {targets.map((t) => (
                      <th key={t} colSpan={4} className="border-l border-slate-700 px-2 pt-2 text-center sm:px-3">+{t}%</th>
                    ))}
                  </tr>
                  <tr>{targets.map((t) => [sortHead(t, 'rate', 'Hit'), sortHead(t, 'min', 'Min'), sortHead(t, 'avg', 'Avg'), sortHead(t, 'max', 'Max')])}</tr>
                </thead>
                <tbody>
                  {byEtf.map((e) => (
                    <tr key={e.symbol} onClick={() => setOnly(only === e.symbol ? '' : e.symbol)} className={`cursor-pointer border-t border-slate-800/70 hover:bg-slate-900/50 ${only === e.symbol ? 'bg-slate-900/70' : ''}`}>
                      <td className="px-2 py-1.5 font-medium text-emerald-300 sm:px-3"><span className="mr-1 text-amber-400">★</span>{e.symbol}</td>
                      <td className="px-2 py-1.5 text-slate-400 sm:px-3">{sectors?.get(e.symbol)?.sector ?? '–'}</td>
                      {smart && <td className="px-2 py-1.5 sm:px-3">{clsCell(e.symbol)}</td>}
                      <td className="px-2 py-1.5 text-right text-slate-300 sm:px-3">{e.signals}</td>
                      {targets.map((t) => {
                        const st = e.stats[t];
                        return [
                          <td key={`${t}r`} className="border-l border-slate-800 px-2 py-1.5 text-right text-slate-300 sm:px-3">{st.n}/{e.signals} <span className="text-slate-500">({st.rate.toFixed(0)}%)</span></td>,
                          <td key={`${t}a`} className="px-2 py-1.5 text-right text-emerald-400 sm:px-3">{st.n ? `${st.min}d` : '–'}</td>,
                          <td key={`${t}b`} className="px-2 py-1.5 text-right text-emerald-400 sm:px-3">{st.n ? `${st.avg.toFixed(1)}d` : '–'}</td>,
                          <td key={`${t}c`} className="px-2 py-1.5 text-right text-emerald-400 sm:px-3">{st.n ? `${st.max}d` : '–'}</td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full whitespace-nowrap text-xs sm:text-sm">
              <thead className="bg-slate-900 text-left text-xs text-slate-400">
                <tr>
                  <th className="px-2 py-2 sm:px-3">
                    <button type="button" onClick={() => setNewestFirst(!newestFirst)} className="hover:text-slate-100">Signal date {newestFirst ? '↓' : '↑'}</button>
                  </th>
                  <th className="px-2 py-2 sm:px-3">ETF</th>
                  <th className="px-2 py-2 sm:px-3">Sector</th>
                  {smart && <th className="px-2 py-2 sm:px-3">Class</th>}
                  <th className="px-2 py-2 text-right sm:px-3">Close</th>
                  <th className="px-2 py-2 text-right sm:px-3">RSI</th>
                  {strategy?.columns.map((c) => (
                    <th key={c.head} title={c.title} className="px-2 py-2 text-right sm:px-3">{c.head}</th>
                  ))}
                  {targets.map((t) => (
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
                    {smart && <td className="px-2 py-1.5 sm:px-3">{clsCell(r.symbol)}</td>}
                    <td className="px-2 py-1.5 text-right text-slate-300 sm:px-3">{inr(r.price)}</td>
                    <td className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{Number.isFinite(r.rsi) ? r.rsi.toFixed(1) : "–"}</td>
                    {strategy?.columns.map((c) => (
                      <td key={c.head} className="px-2 py-1.5 text-right text-slate-400 sm:px-3">{c.cell(r)}</td>
                    ))}
                    {targets.map((t) => (
                      <td key={t} className="px-2 py-1.5 text-right sm:px-3">{cell(reachOf(r, t))}</td>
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
