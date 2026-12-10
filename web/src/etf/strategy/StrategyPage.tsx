import { useEffect, useMemo, useRef, useState } from 'react';
import { loadHistory } from '../analysis/history';
import { inr, pct, signed } from '../format';
import { runEtfMomentumStrategy, TARGETS, type StrategyOutcome } from './momentum';
import { hitCell, HoverTip, navTitle, RsiBadge, stGap, tone } from './cells';
import { multiSort, promote, type SortLevel } from './sortLevels';
import QuarterScan from './QuarterScan';
import FlipStrategy from './FlipStrategy';
import StarredFlip from './StarredFlip';
import { useSectors } from './sector';
import EtfSelect from './EtfSelect';
import type { HRow } from '../analysis/history';
import { VoBadge, VoBucketTable, VoReactionPanel } from './VoPanels';

type Run = { state: 'idle' } | { state: 'running' } | { state: 'error'; message: string } | { state: 'done'; symbol: string; from: string; to: string; out: StrategyOutcome | null; rows: HRow[] };
type SortBy = 'time' | 'pct' | 'st' | 'rsi';

const nextMonth = (ym: string, k: number) => {
  const n = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + k;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
};

/** Each quarter's exit-day VO paired with what came next: the quarter that starts right after it, and whether +10% was reached. */
function nextQuarterItems(qs: StrategyOutcome['quarters']) {
  const by = new Map(qs.map((q) => [q.startMonth, q]));
  return qs.map((q) => {
    const n = by.get(nextMonth(q.startMonth, 3));
    return { vo: q.vo, ret: n && !n.inProgress ? n.pct : null, hit: q.hits[10] != null };
  });
}

function SingleEtf({ symbol, setSymbol, runRequest }: { symbol: string; setSymbol: (s: string) => void; runRequest: number }) {
  const sectors = useSectors();
  const latest = useRef(0);
  const [run, setRun] = useState<Run>({ state: 'idle' });
  const info = sectors?.get(symbol);
  const [levels, setLevels] = useState<SortLevel<SortBy>[]>([{ key: 'time', desc: true }]);
  const [minAbs, setMinAbs] = useState(0);

  const execute = async () => {
    const id = ++latest.current;
    setRun({ state: 'running' });
    try {
      const rows = await loadHistory(symbol);
      if (id === latest.current) setRun({ state: 'done', symbol, from: rows[0].d, to: rows[rows.length - 1].d, out: runEtfMomentumStrategy(rows), rows });
    } catch (e) {
      if (id === latest.current) setRun({ state: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  // Another view (e.g. a click on an ETF in the all-ETFs table) asked for a run of the selected ETF.
  useEffect(() => {
    if (runRequest > 0) void execute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runRequest]);

  const list = useMemo(() => {
    if (run.state !== 'done' || !run.out) return [];
    const q = run.out.quarters.filter((x) => Math.abs(x.pct) >= minAbs);
    return multiSort(q, [{ key: 'time', desc: true }, ...levels], (x, k) => (k === 'time' ? x.startMonth : k === 'pct' ? x.pct : k === 'st' ? stGap(x.exit, x.trend) : x.rsi));
  }, [run, levels, minAbs]);

  const sortBtn = (k: SortBy, label: string) => (
    <button type="button" onClick={() => setLevels(promote(levels, k))} className="hover:text-slate-100">
      {label}{levels[levels.length - 1]?.key === k ? (levels[levels.length - 1].desc ? ' ↓' : ' ↑') : ''}
    </button>
  );

  return (
    <div className="space-y-4">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="text-lg font-semibold text-slate-100">ETF Momentum Strategy</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-400">
            <li>Scan the ETF&apos;s entire daily history.</li>
            <li>A quarter is any 3 consecutive months (Sep–Nov, Aug–Oct, …), so 12 overlapping quarters a year.</li>
            <li>Buy at the close before the quarter starts, sell at the close of its last trading day; report the gain / loss of each quarter.</li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="text-sm text-slate-400" htmlFor="etf">ETF</label>
            <EtfSelect id="etf" value={symbol} onChange={setSymbol} />
            {info && (
              <span className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300" title={info.index}>
                Sector: <span className="font-medium text-emerald-300">{info.sector}</span>
                <span className="text-slate-500"> · {info.index}</span>
              </span>
            )}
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

        {run.state === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-2 sm:px-3 text-sm text-rose-300">{run.message}</p>}

        {run.state === 'done' && !run.out && <p className="text-sm text-slate-400">Not enough history in {run.symbol} to form a full quarter.</p>}

        {run.state === 'done' && run.out && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                ['Quarters tested', String(run.out.quarters.length), 'text-slate-100'],
                ['Profitable', `${run.out.wins} (${run.out.winRate.toFixed(0)}%)`, 'text-emerald-400'],
                ['Losing', String(run.out.losses), 'text-rose-400'],
                ['Average quarter', pct(run.out.avgPct), tone(run.out.avgPct)],
                ['Best / worst', `${pct(run.out.best.pct, 1)} / ${pct(run.out.worst.pct, 1)}`, 'text-slate-100'],
              ].map(([k, v, c]) => (
                <div key={k} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="text-xs text-slate-500">{k}</div>
                  <div className={`mt-1 text-lg font-semibold ${c}`}>{v}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              {run.symbol}{sectors?.get(run.symbol) ? ` · ${sectors.get(run.symbol)!.sector}` : ''} · data {run.from} → {run.to}. Gain is per unit in ₹, entry/exit are closing prices; the latest quarter is provisional until its last month ends. Hover an entry or exit cell to see that day’s NAV and the close’s premium / discount to it. Supertrend is the daily indicator (ATR 10, multiplier 3) on the quarter’s exit date: Bullish = close above the line, Bearish = below. RSI is the daily 14-period RSI on the same date: Bullish at 50 or above, Bearish below (70+ overbought, 30 or below oversold). “Days to +X%” assumes a buy at that quarter’s exit close (its last trading day) and counts days until a daily high first reaches +X%, searching to the end of the data.
            </p>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <div role="group" aria-label="Minimum return filter" className="inline-flex rounded-full border border-slate-700 p-0.5">
                {[0, 10, 15].map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={minAbs === m}
                    onClick={() => setMinAbs(m)}
                    className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${minAbs === m ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`}
                  >
                    {m ? `±${m}% or more` : 'All'}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">Showing {list.length} of {run.out.quarters.length} quarters</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className="px-2 py-2 sm:px-3">{sortBtn('time', 'Quarter')}</th>
                    <th className="px-2 py-2 sm:px-3">Entry</th>
                    <th className="px-2 py-2 sm:px-3">Exit</th>
                    <th className="px-2 py-2 sm:px-3 text-right">Gain / loss (₹)</th>
                    <th className="px-2 py-2 sm:px-3 text-right">{sortBtn('pct', 'Return')}</th>
                    <th className="px-2 py-2 sm:px-3">{sortBtn('st', 'Supertrend (Daily)')}</th>
                    <th className="px-2 py-2 sm:px-3">{sortBtn('rsi', 'RSI (Daily, 14)')}</th>
                    <th className="px-2 py-2 text-right sm:px-3">VO (5/10)</th>
                    {TARGETS.map((t) => (
                      <th key={t} className="px-2 py-2 sm:px-3 text-right">Days to +{t}%</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((q) => (
                    <tr key={q.startMonth} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className="sticky left-0 bg-slate-950 px-2 py-1.5 text-slate-100 sm:px-3">{q.label}{q.inProgress && <span className="ml-2 rounded bg-amber-500/15 px-1.5 text-xs text-amber-300">in progress</span>}</td>
                      <td className="px-2 py-1.5 sm:px-3 text-slate-400"><HoverTip text={navTitle(q.entry, q.entryNav)}>{q.entryDate} · {inr(q.entry)}</HoverTip></td>
                      <td className="px-2 py-1.5 sm:px-3 text-slate-400"><HoverTip text={navTitle(q.exit, q.exitNav)}>{q.exitDate} · {inr(q.exit)}</HoverTip></td>
                      <td className={`px-2 py-1.5 sm:px-3 text-right ${tone(q.gain)}`}>{signed(q.gain)}</td>
                      <td className={`px-2 py-1.5 sm:px-3 text-right font-medium ${tone(q.pct)}`}>{pct(q.pct)}</td>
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
                        <td key={t} className="whitespace-nowrap px-2 py-1.5 sm:px-3 text-right">{hitCell(q.hits[t])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <VoBucketTable
              title={<>Quarters by Volume Oscillator at the exit close <span className="font-normal text-slate-500">· does a volume surge on the last day mean the next leg goes on?</span></>}
              items={nextQuarterItems(run.out.quarters)}
              retLabel="next-quarter return"
              hitLabel="Reached +10% later"
              note="“Next-quarter return” is the quarter that starts where this one ends (bought at this exit close, held 3 months); “Reached +10% later” counts quarters whose later daily highs touched +10% from the exit close, searching to the end of the data."
            />
            <VoReactionPanel rows={run.rows} symbol={run.symbol} />
          </>
        )}
    </div>
  );
}

type Tab = 'single' | 'scan' | 'flip' | 'starred';

export default function StrategyPage() {
  const [tab, setTab] = useState<Tab>('single');
  const [scanOpened, setScanOpened] = useState(false);
  const [flipOpened, setFlipOpened] = useState(false);
  const [starredOpened, setStarredOpened] = useState(false);
  const [symbol, setSymbol] = useState('PSUBNKBEES');
  const [runRequest, setRunRequest] = useState(0);
  const openEtf = (s: string) => {
    setSymbol(s);
    setRunRequest((n) => n + 1);
    setTab('single');
  };
  const show = (t: Tab) => {
    if (t === 'scan') setScanOpened(true);
    if (t === 'flip') setFlipOpened(true);
    if (t === 'starred') setStarredOpened(true);
    setTab(t);
  };
  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${active ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`;
  return (
    <div className="min-h-screen bg-slate-950 font-mono text-slate-200">
      <div className="mx-auto w-full max-w-[1500px] space-y-4 px-4 py-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100">Strategy Tester</h1>
            <p className="mt-0.5 text-sm text-slate-400">Run a strategy over an ETF&apos;s full daily history, or compare all ETFs in one quarter.</p>
          </div>
          <nav className="flex gap-4 text-sm">
            <a href="#/ema-rsi" className="text-emerald-400 underline-offset-2 hover:text-emerald-300 hover:underline">EMA + RSI Strategy →</a>
            <a href="#/btst" className="text-emerald-400 underline-offset-2 hover:text-emerald-300 hover:underline">BTST Strategies →</a>
            <a href="#/volume" className="text-emerald-400 underline-offset-2 hover:text-emerald-300 hover:underline">Volume Strategy →</a>
            <a href="#/etf" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">← ETF Tracker</a>
            <a href="#/" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">FII Tracker</a>
          </nav>
        </header>
        <div role="group" aria-label="View" className="inline-flex rounded-full border border-slate-700 p-0.5">
          <button type="button" aria-pressed={tab === 'single'} onClick={() => show('single')} className={chip(tab === 'single')}>One ETF · all quarters</button>
          <button type="button" aria-pressed={tab === 'scan'} onClick={() => show('scan')} className={chip(tab === 'scan')}>All ETFs · one quarter</button>
          <button type="button" aria-pressed={tab === 'flip'} onClick={() => show('flip')} className={chip(tab === 'flip')}>EMA 9/26 cross + RSI</button>
          <button type="button" aria-pressed={tab === 'starred'} onClick={() => show('starred')} className={chip(tab === 'starred')}>★ Starred ETFs · EMA cross</button>
        </div>
        {/* Both views stay mounted once opened, so switching back keeps the loaded data and selections. */}
        <div hidden={tab !== 'single'}>
          <SingleEtf symbol={symbol} setSymbol={setSymbol} runRequest={runRequest} />
        </div>
        {scanOpened && (
          <div hidden={tab !== 'scan'}>
            <QuarterScan onOpenEtf={openEtf} />
          </div>
        )}
        {flipOpened && (
          <div hidden={tab !== 'flip'}>
            <FlipStrategy />
          </div>
        )}
        {starredOpened && (
          <div hidden={tab !== 'starred'}>
            <StarredFlip />
          </div>
        )}
      </div>
    </div>
  );
}
