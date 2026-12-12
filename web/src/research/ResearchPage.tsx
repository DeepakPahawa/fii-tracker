// Signal research: a staged search for an entry that avoids trends that are ending. Each page varies one part of the
// strategy, starting from the best variant of the page before: EMA pair → RSI on three timeframes → trend-ending filters
// → exits → a leaderboard of the combinations. Everything is worked out from the loaded data, in a worker.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadHistory, type HRow } from '../etf/analysis/history';
import { compact, pct } from '../etf/format';
import { STARRED, useEtfList } from '../etf/strategy/etfList';
import { DEFAULT_EXCLUDED } from '../etf/strategy/poolEngine';
import { SPLIT_DATE } from '../etf/strategy/mtfStats';
import { TARGETS } from '../etf/strategy/stRsiFlip';
import type { SortLevel } from '../etf/strategy/sortLevels';
import Candidate from './Candidate';
import { DEFAULT_FILTERS, ENTRY_COLS, EXIT_COLS, FILTER_COLS, METRIC_COLS, RANKS, RSI_COLS, SUMMARY_COLS, rankValue, ranked, fold, MIN_SIGNALS, type Rank } from './columns';
import { combos, emaGrid, exitGrid, filterCombos, rsiGrid, singleFilters, FASTS, SLOWS, SLOW_RATIO, RSI_LENS, RSI_D, RSI_HTF, PAIR_TOP, TRIPLE_TOP, COMBO_TOP } from './grids';
import { ResearchTable, type Col, type Filter } from './ResearchTable';
import { Runner } from './runner';
import { LOCK_DAYS, type Score } from './score';
import { BASE, EXITS, FILTERS, describe, encode, exitById, keyOf, type ExitId, type Variant } from './variant';

export type ResearchView = 'ema' | 'rsi' | 'trend' | 'exits' | 'board' | 'candidate';

type Load = { s: 'loading'; done: number; total: number } | { s: 'error'; message: string } | { s: 'done'; data: { symbol: string; rows: HRow[] }[]; failed: string[] };
type Stage = { key: string; scores: Score[] | null; done: number; total: number; error?: string };

/** Runs `variants` in the worker whenever they change; the previous run is cancelled. */
function useStage(runner: Runner | null, variants: Variant[] | null, excluded: string[]): Stage {
  const key = variants ? JSON.stringify([variants.map(keyOf), excluded]) : '';
  const [st, setSt] = useState<Stage>({ key: '', scores: null, done: 0, total: 0 });
  useEffect(() => {
    if (!runner || !variants) return;
    setSt({ key, scores: null, done: 0, total: variants.length });
    const job = runner.run(variants, excluded, (done, total) => setSt((s) => (s.key === key ? { ...s, done, total } : s)));
    job.done.then((scores) => scores && setSt({ key, scores, done: variants.length, total: variants.length })).catch((e: Error) => setSt({ key, scores: null, done: 0, total: 0, error: e.message }));
    return () => runner.cancel(job.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner, key]);
  return st.key === key ? st : { key, scores: null, done: 0, total: variants?.length ?? 0 };
}

/** The starting point a page uses: the row picked in its "Starting from" list, else the best of the stage before. */
function pickBase(prev: Score[], picked: string | undefined): Score | null {
  return prev.find((s) => s.key === picked) ?? prev[0] ?? null;
}

const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`;
const selectCls = 'max-w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-accent';

export default function ResearchPage({ view }: { view: ResearchView }) {
  const etfs = useEtfList();
  const starred = useMemo(() => etfs.filter((e) => STARRED.has(e.symbol)).map((e) => e.symbol), [etfs]);
  const [load, setLoad] = useState<Load>({ s: 'loading', done: 0, total: 0 });
  const [runner, setRunner] = useState<Runner | null>(null);
  const [rank, setRank] = useState<Rank>('perMonth');
  const [allEtfs, setAllEtfs] = useState(false);
  const [exit, setExit] = useState<ExitId>(BASE.exit);
  const [target, setTarget] = useState(BASE.target);
  const [picks, setPicks] = useState<Partial<Record<'rsi' | 'trend' | 'exits', string>>>({});
  const [sorts, setSorts] = useState<Record<string, SortLevel<string>[]>>({});
  const [filters, setFilters] = useState<Record<string, Record<string, Filter>>>({});
  const [boardTab, setBoardTab] = useState<Rank>('perMonth');

  useEffect(() => {
    if (!starred.length) return;
    let live = true;
    setLoad({ s: 'loading', done: 0, total: starred.length });
    (async () => {
      const data: { symbol: string; rows: HRow[] }[] = [];
      const failed: string[] = [];
      let done = 0;
      await Promise.all(
        starred.map(async (symbol) => {
          try {
            data.push({ symbol, rows: await loadHistory(symbol) });
          } catch {
            failed.push(symbol);
          }
          if (live) setLoad({ s: 'loading', done: ++done, total: starred.length });
        }),
      );
      if (live) setLoad({ s: 'done', data, failed });
    })().catch((e) => live && setLoad({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starred.join(',')]);

  useEffect(() => {
    if (load.s !== 'done') return;
    const r = new Runner(load.data);
    setRunner(r);
    return () => r.close();
  }, [load]);

  const excluded = useMemo(() => (allEtfs ? [] : [...DEFAULT_EXCLUDED]), [allEtfs]);
  const start = useMemo<Variant>(() => ({ ...BASE, exit, target: exitById.get(exit)!.usesTarget ? target : BASE.target }), [exit, target]);

  // Stage 1: EMA pairs.
  const emaVars = useMemo(() => emaGrid(start), [start]);
  const ema = useStage(runner, emaVars, excluded);
  const emaBest = useMemo(() => ranked(ema.scores, rank), [ema.scores, rank]);
  // Stage 2: RSI on the chosen pair.
  const rsiBase = pickBase(emaBest, picks.rsi);
  const rsiVars = useMemo(() => (rsiBase ? rsiGrid(rsiBase.v) : null), [rsiBase?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const rsi = useStage(runner, rsiVars, excluded);
  const rsiBest = useMemo(() => ranked(rsi.scores, rank), [rsi.scores, rank]);
  // Stage 3: trend-ending filters, singles then the best pairs and triples.
  const trendBase = pickBase(rsiBest, picks.trend);
  const singleVars = useMemo(() => (trendBase ? singleFilters(trendBase.v) : null), [trendBase?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const singles = useStage(runner, singleVars, excluded);
  const singleBest = useMemo(() => ranked(singles.scores, rank), [singles.scores, rank]);
  const comboVars = useMemo(() => (trendBase && singles.scores ? filterCombos(trendBase.v, singleBest) : null), [trendBase?.key, singleBest]); // eslint-disable-line react-hooks/exhaustive-deps
  const multi = useStage(runner, comboVars, excluded);
  const trendScores = useMemo(() => (singles.scores ? [...singles.scores, ...(multi.scores ?? [])] : null), [singles.scores, multi.scores]);
  const trendBest = useMemo(() => ranked(trendScores, rank), [trendScores, rank]);
  // Stage 4: exits on the chosen entry.
  const exitsBase = pickBase(trendBest, picks.exits);
  const exitVars = useMemo(() => (exitsBase ? exitGrid(exitsBase.v) : null), [exitsBase?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const exits = useStage(runner, exitVars, excluded);
  const exitBest = useMemo(() => ranked(exits.scores, rank), [exits.scores, rank]);
  // Leaderboard: every row seen, plus the best of each stage combined.
  const comboAll = useMemo(() => (exits.scores && emaBest.length && rsiBest.length && trendBest.length && exitBest.length ? combos(emaBest, rsiBest, trendBest, exitBest) : null), [exits.scores, emaBest, rsiBest, trendBest, exitBest]);
  const board = useStage(runner, comboAll, excluded);
  const boardRows = useMemo(() => {
    const m = new Map<string, Score>();
    for (const list of [ema.scores, rsi.scores, trendScores, exits.scores, board.scores]) for (const s of list ?? []) m.set(s.key, s);
    return fold([...m.values()]);
  }, [ema.scores, rsi.scores, trendScores, exits.scores, board.scores]);

  if (view === 'candidate') return <Candidate />;

  const table = (id: string, rows: Score[] | null, cols: Col<Score>[], base: Score | null, next?: 'rsi' | 'trend' | 'exits', sortRank: Rank = rank) => (
    <ResearchTable
      rows={rows ?? []}
      cols={[...cols, ...METRIC_COLS]}
      rowKey={(s) => s.key}
      sort={sorts[`${id}:${sortRank}`] ?? [{ key: sortRank, desc: true }]}
      onSort={(s) => setSorts((m) => ({ ...m, [`${id}:${sortRank}`]: s }))}
      filters={filters[id] ?? DEFAULT_FILTERS}
      onFilters={(f) => setFilters((m) => ({ ...m, [id]: f }))}
      defaultFilters={DEFAULT_FILTERS}
      highlight={(s) => s.key === base?.key}
      detail={(s) => <Years s={s} />}
      actions={(s) => (
        <span className="inline-flex gap-2">
          {next && (
            <button type="button" onClick={() => setPicks((p) => ({ ...p, [next]: s.key }))} className="rounded-full border border-slate-700 px-2.5 py-0.5 text-xs text-slate-300 hover:text-slate-100">
              Start next page here
            </button>
          )}
          <a href={`#/research/candidate?v=${encode(s.v)}`} className="rounded-full border border-slate-700 px-2.5 py-0.5 text-xs text-accent hover:text-slate-100">
            Open
          </a>
        </span>
      )}
    />
  );

  const header = (title: string, body: ReactNode, opts: { exitPicker?: boolean } = {}) => (
    <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <h2 className="text-lg font-semibold text-slate-100">Signal research · {title}</h2>
      <div className="space-y-1 text-sm text-slate-400">{body}</div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-slate-400">Rank by</span>
        <div role="group" aria-label="Rank by" className="inline-flex rounded-full border border-slate-700 p-0.5">
          {RANKS.map((r) => (
            <button key={r.id} type="button" aria-pressed={rank === r.id} onClick={() => setRank(r.id)} className={chip(rank === r.id)}>{r.label}</button>
          ))}
        </div>
        <div role="group" aria-label="Traded ETFs" className="inline-flex rounded-full border border-slate-700 p-0.5">
          <button type="button" aria-pressed={!allEtfs} onClick={() => setAllEtfs(false)} className={chip(!allEtfs)}>Without the {DEFAULT_EXCLUDED.length} excluded</button>
          <button type="button" aria-pressed={allEtfs} onClick={() => setAllEtfs(true)} className={chip(allEtfs)}>All ★ ETFs</button>
        </div>
        {opts.exitPicker && (
          <>
            <label htmlFor="rs-exit" className="text-slate-400">Exit</label>
            <select id="rs-exit" value={exit} onChange={(e) => setExit(e.target.value as ExitId)} className={selectCls}>
              {EXITS.map((x) => <option key={x.id} value={x.id}>{x.label(target)}</option>)}
            </select>
            {exitById.get(exit)!.usesTarget && (
              <select aria-label="Target" value={target} onChange={(e) => setTarget(Number(e.target.value))} className={selectCls}>
                {TARGETS.map((t) => <option key={t} value={t}>+{t}%</option>)}
              </select>
            )}
          </>
        )}
      </div>
      {load.s === 'done' && load.failed.length > 0 && <p className="text-xs text-rose-300">No data for {load.failed.join(', ')}.</p>}
    </section>
  );

  const startFrom = (label: string, list: Score[], base: Score | null, slot: 'rsi' | 'trend' | 'exits') =>
    base && (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`rs-from-${slot}`} className="text-slate-400">Starting from ({label})</label>
        <select id={`rs-from-${slot}`} value={base.key} onChange={(e) => setPicks((p) => ({ ...p, [slot]: e.target.value }))} className={selectCls}>
          {list.slice(0, 15).map((s, k) => (
            <option key={s.key} value={s.key}>
              {k + 1}. {line(s)} · {RANKS.find((r) => r.id === rank)!.label} {fmtRank(s, rank)}
            </option>
          ))}
        </select>
      </div>
    );

  const progress = (...st: Stage[]) => {
    const running = st.filter((s) => s.total && !s.scores);
    if (load.s === 'loading') return <p className="text-sm text-slate-400">Loading… {load.done}/{load.total} ETFs</p>;
    if (load.s === 'error') return <p role="alert" className="text-sm text-rose-300">{load.message}</p>;
    const err = st.find((s) => s.error);
    if (err) return <p role="alert" className="text-sm text-rose-300">{err.error}</p>;
    if (!running.length) return null;
    const done = running.reduce((a, s) => a + s.done, 0);
    const total = running.reduce((a, s) => a + s.total, 0);
    return (
      <div className="space-y-1 text-sm text-slate-400">
        <p>Testing variants… {done}/{total}</p>
        <div className="h-1.5 w-64 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-accent transition-[width]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      </div>
    );
  };

  const waiting = (what: string) => <p className="text-sm text-slate-500">Waiting for {what} to finish…</p>;
  const yearsNote = <p>Columns under “Before {SPLIT_DATE.slice(0, 4)}” and “{SPLIT_DATE.slice(0, 4)} on” repeat the key figures for each part of the data. A variant that is strong in only one part probably fits luck, not a rule that keeps working.</p>;
  const metricsNote = <p>Each page starts from the best row of the page before that has at least {MIN_SIGNALS} signals and figures in both parts of the data; variants that take exactly the same trades show as one row (the simplest). Fell hard: signals that fell 10% or more before +5%, the trend ending under the trade. Locked: trades held more than {LOCK_DAYS} trading days. Per month locked: profit per month the money sits in trades. The highlighted row is this page’s starting point.</p>;
  const baseline = (s: Score | null | undefined, what: string) => s && <p>{what}: {line(s)} — per month locked {fmtRank(s, 'perMonth')}, pool CAGR {fmtRank(s, 'cagr')}, fell hard {s.all.fellHard?.toFixed(1)}%, {s.all.signals} signals.</p>;
  const liveRow = (rows: Score[] | null) => rows?.find((s) => s.key === keyOf(start));

  if (view === 'ema')
    return (
      <div className="space-y-4">
        {header('EMA pairs', (
          <>
            <p>Every daily EMA fast/slow cross-up with daily RSI(14) above {BASE.rsiD}, bought at the signal-day close. Fast EMA {FASTS.join(', ')} × slow EMA {SLOWS.join(', ')}, keeping pairs where slow ≥ {SLOW_RATIO} × fast ({emaVars.length} pairs). The exit's “EMA fast &lt; EMA slow” uses the same pair.</p>
            {baseline(liveRow(ema.scores), 'The live EMA 9/26 page')}
            {metricsNote}
            {yearsNote}
          </>
        ), { exitPicker: true })}
        {progress(ema)}
        {ema.scores && table('ema', ema.scores, ENTRY_COLS, liveRow(ema.scores) ?? null, 'rsi')}
      </div>
    );

  if (view === 'rsi')
    return (
      <div className="space-y-4">
        {header('RSI by timeframe', (
          <>
            <p>On one EMA pair: RSI length {RSI_LENS.join(', ')} × daily RSI above {RSI_D.map((x) => x ?? 'off').join(', ')} × weekly RSI above {RSI_HTF.map((x) => x ?? 'off').join(', ')} × monthly RSI above {RSI_HTF.map((x) => x ?? 'off').join(', ')} × daily RSI rising or not ({rsiVars?.length ?? 0} variants). Weekly and monthly RSI use the completed weeks / months plus the current one at the signal-day close.</p>
            {baseline(rsiBase, 'Starting point')}
            {metricsNote}
            {yearsNote}
          </>
        ), { exitPicker: true })}
        {startFrom('best EMA pairs', emaBest, rsiBase, 'rsi')}
        {progress(ema, rsi)}
        {!rsiBase && ema.scores && waiting('the EMA page')}
        {rsi.scores && table('rsi', fold(rsi.scores), [...ENTRY_COLS, ...RSI_COLS], rsiBase, 'trend')}
      </div>
    );

  if (view === 'trend')
    return (
      <div className="space-y-4">
        {header('Trend-ending filters', (
          <>
            <p>Filters meant to keep out entries taken as a trend is ending: {FILTERS.length} on their own ({[...new Set(FILTERS.map((f) => f.group))].join(', ')}), then pairs of the best {PAIR_TOP} and triples of the best {TRIPLE_TOP} by the ranking. Filters that test the same thing at different strengths are not combined. Type in the Filters box to find one.</p>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-500">
              {FILTERS.map((f) => <li key={f.id}><span className="text-slate-400">{f.group}:</span> {f.label}</li>)}
            </ul>
            {baseline(trendBase, 'Starting point (no filter)')}
            {metricsNote}
            {yearsNote}
          </>
        ), { exitPicker: true })}
        {startFrom('best RSI settings', rsiBest, trendBase, 'trend')}
        {progress(ema, rsi, singles, multi)}
        {!trendBase && rsi.scores && waiting('the RSI page')}
        {trendScores && table('trend', fold(trendScores), [...FILTER_COLS], trendBase, 'exits')}
      </div>
    );

  if (view === 'exits')
    return (
      <div className="space-y-4">
        {header('Exits that free the money', (
          <>
            <p>On one entry, every exit at every target from +5% down to +1% ({exitVars?.length ?? 0} variants). The standard exits are the Results tab's; the others add longer time stops, −3% / −5% stops, an ATR trailing stop, a Chandelier exit and a Supertrend flip. Sort by “Locked &gt; {LOCK_DAYS}d” or “Avg days held” to see which exits free the money soonest.</p>
            {baseline(exitsBase, 'Starting point')}
            {metricsNote}
            {yearsNote}
          </>
        ))}
        {startFrom('best filter sets', trendBest, exitsBase, 'exits')}
        {progress(ema, rsi, singles, multi, exits)}
        {!exitsBase && trendScores && waiting('the trend-ending page')}
        {exits.scores && table('exits', exits.scores, EXIT_COLS, exitsBase)}
      </div>
    );

  // Leaderboard
  return (
    <div className="space-y-4">
      {header('Leaderboard', (
        <>
          <p>Every variant tested on the four pages, plus the best {COMBO_TOP} EMA pairs × {COMBO_TOP} RSI settings × {COMBO_TOP} filter sets × {COMBO_TOP} exits combined ({comboAll?.length ?? 0} combinations). One tab per ranking. Open a row to see it with the Signals and Results tabs.</p>
          {baseline(boardRows.find((s) => s.key === keyOf(BASE)), 'The live EMA 9/26 page')}
          {metricsNote}
          {yearsNote}
        </>
      ))}
      {progress(ema, rsi, singles, multi, exits, board)}
      <div role="group" aria-label="Leaderboard ranking" className="inline-flex rounded-full border border-slate-700 p-0.5">
        {RANKS.map((r) => (
          <button key={r.id} type="button" aria-pressed={boardTab === r.id} onClick={() => setBoardTab(r.id)} className={chip(boardTab === r.id)}>{r.label}</button>
        ))}
      </div>
      {boardRows.length > 0 && table(`board-${boardTab}`, boardRows, [...SUMMARY_COLS, ...EXIT_COLS.slice(1)], null, undefined, boardTab)}
    </div>
  );
}

function fmtRank(s: Score, r: Rank) {
  const v = rankValue(s, r);
  return v == null ? '–' : pct(v, 2);
}

function line(s: Score) {
  const d = describe(s.v);
  return [d.entry, d.rsi, d.filters === 'none' ? '' : d.filters, d.exit].filter(Boolean).join(' · ');
}

/** Year-by-year pool for one variant (open trades at cost). */
function Years({ s }: { s: Score }) {
  return (
    <div className="space-y-2 text-xs">
      <p className="text-slate-400">{line(s)}</p>
      <table className="whitespace-nowrap">
        <thead className="text-slate-500">
          <tr>
            <th className="px-2 text-left">Year</th>
            <th className="px-2 text-right">Signals</th>
            <th className="px-2 text-right">End of year</th>
            <th className="px-2 text-right">Growth</th>
          </tr>
        </thead>
        <tbody>
          {s.years.map((y) => (
            <tr key={y.year} className="text-slate-300">
              <td className="px-2">{y.year}</td>
              <td className="px-2 text-right">{y.signals}</td>
              <td className="px-2 text-right">₹{compact(y.end)}</td>
              <td className={`px-2 text-right ${y.growth > 0 ? 'text-emerald-400' : y.growth < 0 ? 'text-rose-400' : 'text-slate-400'}`}>{pct(y.growth, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
