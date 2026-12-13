import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { loadHistory, type HRow } from '../analysis/history';
import { compact, inr, pct } from '../format';
import { heat, Pills, tone } from './cells';
import EtfSelect from './EtfSelect';
import GreenMonths from './GreenMonths';
import { BULLISH_MIN_YEARS, BULLISH_RATE, isBullish } from './bullishMonths';
import { useSectors } from './sector';
import {
  CAPITAL,
  DIP_TARGETS,
  ENTRY_KINDS,
  FALLING_UP_RATE,
  FALLS,
  HIGH_LOOKBACK,
  MIN_YEARS,
  MONTHLY_GOAL_PCT,
  MONTH_NAMES,
  PER_TRADE,
  SLOTS,
  RANGE_REL,
  RISING_UP_RATE,
  character,
  hitsNeeded,
  runGrid,
  variantId,
  type Character,
  type DipOutcome,
  type DipResult,
  type EntryKind,
  type MonthClass,
  type FillRule,
  type SeasonFilter,
} from './characterEngine';

type State = { s: 'idle' } | { s: 'loading' } | { s: 'error'; message: string } | { s: 'done'; symbol: string; rows: HRow[]; ch: Character };

const th = 'px-2 py-2 sm:px-3';
const td = 'px-2 py-1.5 sm:px-3';
const rupee = (n: number) => `₹${inr(n, 0)}`;
const delta = (n: number) => `${n < 0 ? '−' : '+'}₹${inr(Math.abs(n), 0)}`;
const GOAL = (CAPITAL * MONTHLY_GOAL_PCT) / 100;

const CLS_TONE: Record<MonthClass, string> = {
  Rising: 'bg-emerald-500/15 text-emerald-400',
  Falling: 'bg-rose-500/15 text-rose-400',
  'Range bound': 'bg-sky-500/15 text-sky-300',
  Mixed: 'bg-slate-500/15 text-slate-300',
  'Too few years': 'text-slate-600',
};
const ROW_TONE: Record<DipOutcome, string> = { target: 'bg-emerald-500/10', skipped: 'bg-amber-400/10', open: 'bg-rose-500/10' };
const SEASONS: { id: SeasonFilter; label: string }[] = [
  { id: 'all', label: 'Every month' },
  { id: 'noFalling', label: 'Skip Falling months' },
  { id: 'rangeOnly', label: 'Range-bound months only' },
  { id: 'bullish', label: 'Bullish months only' },
];

const Tile = ({ k, v, c = 'text-slate-100', sub }: { k: string; v: string; c?: string; sub?: string }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
    <div className="text-xs text-slate-500">{k}</div>
    <div className={`mt-1 text-lg font-semibold ${c}`}>{v}</div>
    {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
  </div>
);

const list = (xs: string[]) => (xs.length ? xs.join(', ') : 'none');

type SortKey = 'goal' | 'sales' | 'avg' | 'profit' | 'maxDays' | 'dip';

type Tab = 'one' | 'green';

export default function CharacterPage() {
  const [tab, setTab] = useState<Tab>('one');
  const [greenOpened, setGreenOpened] = useState(false);
  return (
    <div className="space-y-4">
      <Pills
        label="ETF character view"
        value={tab}
        options={[{ id: 'one' as const, label: 'One ETF' }, { id: 'green' as const, label: 'Green months' }]}
        onChange={(t) => {
          setTab(t);
          if (t === 'green') setGreenOpened(true);
        }}
      />
      <div hidden={tab !== 'one'}><OneEtf /></div>
      {greenOpened && <div hidden={tab !== 'green'}><GreenMonths /></div>}
    </div>
  );
}

function OneEtf() {
  const sectors = useSectors();
  const [symbol, setSymbol] = useState('NIFTYBEES');
  const [state, setState] = useState<State>({ s: 'idle' });
  const [season, setSeason] = useState<SeasonFilter>('all');
  const [fill, setFill] = useState<FillRule>('high');
  const [kindFilter, setKindFilter] = useState<EntryKind | 'all'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('goal');
  const [picked, setPicked] = useState<string | null>(null);
  const [incomeYear, setIncomeYear] = useState<number | 'all'>('all');
  const [ledgerYear, setLedgerYear] = useState<number | 'all'>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setState({ s: 'loading' });
    loadHistory(symbol)
      .then((rows) => {
        if (id === latest.current) setState({ s: 'done', symbol, rows, ch: character(rows) });
      })
      .catch((e) => {
        if (id === latest.current) setState({ s: 'error', message: e instanceof Error ? e.message : String(e) });
      });
  }, [symbol]);

  const grid = useMemo(
    () => (state.s === 'done' ? runGrid(state.rows, state.ch.months.map((m) => m.cls), season, fill, state.ch.months.map((m) => isBullish({ up: m.up, n: m.years }))) : []),
    [state, season, fill],
  );

  const sorted = useMemo(() => {
    const val = (r: DipResult) => (sortKey === 'goal' ? r.goalMonths : sortKey === 'sales' ? r.salesPerMonth : sortKey === 'avg' ? r.avgMonth : sortKey === 'profit' ? r.profit : sortKey === 'maxDays' ? -r.maxDays : r.worstDip);
    return grid.filter((r) => kindFilter === 'all' || r.variant.kind === kindFilter).sort((a, b) => val(b) - val(a) || b.avgMonth - a.avgMonth);
  }, [grid, sortKey, kindFilter]);

  const sel = sorted.find((r) => variantId(r.variant) === picked) ?? sorted[0];

  const ch = state.s === 'done' ? state.ch : null;
  const info = sectors?.get(symbol);

  const sortBtn = (k: SortKey, label: string) => (
    <button type="button" onClick={() => setSortKey(k)} className="hover:text-slate-100">
      {label}
      {sortKey === k ? ' ↓' : ''}
    </button>
  );

  const kindName = (k: string) => ENTRY_KINDS.find((e) => e.id === k)!.name;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">One ETF · Character and dip-buy income</h2>
        <p className="mt-2 text-sm text-slate-400">
          How the chosen ETF behaves in each calendar month across its history (which months rise, fall or move sideways), then dip-buy strategies with no stop-loss: buy with one of {SLOTS} equal slots ({rupee(PER_TRADE)} each to start) after a fall of {FALLS.map((f) => `${f}%`).join(', ')} ({ENTRY_KINDS.length} ways of measuring the fall), and sell that lot only when a later day reaches +{DIP_TARGETS.join('%, +')}%, however long it takes. Run on a {rupee(CAPITAL)} fund against a goal of {MONTHLY_GOAL_PCT}% ({rupee(GOAL)}) income a month.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm text-slate-400" htmlFor="char-etf">ETF</label>
          <EtfSelect id="char-etf" value={symbol} onChange={(s) => { setSymbol(s); setPicked(null); }} />
          {info && (
            <span className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300" title={info.index}>
              Sector: <span className="font-medium text-emerald-300">{info.sector}</span>
              <span className="text-slate-500"> · {info.index}</span>
            </span>
          )}
          {state.s === 'loading' && <span className="text-sm text-slate-500">Loading…</span>}
        </div>
      </section>

      {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

      {ch && state.s === 'done' && (
        <>
          {/* ───── Character ───── */}
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">{state.symbol} · character</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Tile k="Data" v={`${ch.years.toFixed(1)} years`} sub={`${ch.from} → ${ch.to}`} />
              <Tile k="CAGR (price)" v={pct(ch.cagr)} c={tone(ch.cagr)} />
              <Tile k="Yearly volatility" v={`${ch.vol.toFixed(1)}%`} />
              <Tile k="Average month, either way" v={`±${ch.overallAvgAbs.toFixed(2)}%`} />
              <Tile k="Worst fall from a peak" v={pct(ch.maxDd, 1)} c="text-rose-400" sub={`${ch.maxDdPeak} → ${ch.maxDdTrough}`} />
              <Tile k="Back to that peak" v={ch.recoveryDays === null ? 'not yet' : `${ch.recoveryDays} trading days`} />
            </div>
            {(() => {
              const by = (c: MonthClass) => ch.months.filter((m) => m.cls === c).map((m) => MONTH_NAMES[m.month]);
              const best = [...ch.windows].filter((w) => w.years >= MIN_YEARS).sort((a, b) => b.upRate - a.upRate || b.avg - a.avg)[0];
              const weakest = [...ch.windows].filter((w) => w.years >= MIN_YEARS).sort((a, b) => a.upRate - b.upRate || a.avg - b.avg)[0];
              const dipMonths = [...ch.months].sort((a, b) => b.dipDaysPerYear - a.dipDaysPerYear).slice(0, 3).filter((m) => m.dipDaysPerYear > 0);
              return (
                <ul className="list-disc space-y-1 rounded-xl border border-slate-800 bg-slate-900/60 p-4 pl-8 text-sm text-slate-300">
                  <li><span className="text-emerald-400">Bullish months</span> (green in {BULLISH_RATE}% of years or more, at least {BULLISH_MIN_YEARS} years; the months the “Bullish months only” filters trade): {list(ch.months.filter((m) => isBullish({ up: m.up, n: m.years })).map((m) => MONTH_NAMES[m.month]))}.</li>
                  <li><span className="text-emerald-400">Rising months</span> (up in {RISING_UP_RATE}% of years or more): {list(by('Rising'))}.</li>
                  <li><span className="text-sky-300">Range-bound months</span> (moves of at most {Math.round(RANGE_REL * 100)}% of its average month, ±{(RANGE_REL * ch.overallAvgAbs).toFixed(2)}%): {list(by('Range bound'))}.</li>
                  <li><span className="text-rose-400">Falling months</span> (up in {FALLING_UP_RATE}% of years or fewer): {list(by('Falling'))}. Mixed: {list(by('Mixed'))}.</li>
                  {best && <li>3-month season up most often: <b>{best.label}</b>, up in {best.up} of {best.years} years, average {pct(best.avg)}.{weakest && ` Least often: ${weakest.label}, up in ${weakest.up} of ${weakest.years}, average ${pct(weakest.avg)}.`}</li>}
                  <li>Months with the most {ch.dipFall}% one-day falls: {dipMonths.length ? dipMonths.map((m) => `${MONTH_NAMES[m.month]} (${m.dipDaysPerYear.toFixed(1)} a year)`).join(', ') : `no ${ch.dipFall}% one-day falls in the data`}.</li>
                </ul>
              );
            })()}

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Month</th>
                    <th className={th}>Character</th>
                    <th className={`${th} text-right`}>Years up</th>
                    <th className={`${th} text-right`}>Average</th>
                    <th className={`${th} text-right`}>Median</th>
                    <th className={`${th} text-right`}>Avg size (±)</th>
                    <th className={`${th} text-right`}>Avg high–low range</th>
                    <th className={`${th} text-right`}>Best</th>
                    <th className={`${th} text-right`}>Worst</th>
                    <th className={`${th} text-right`}>{ch.dipFall}% fall days / year</th>
                  </tr>
                </thead>
                <tbody>
                  {ch.months.map((m) => (
                    <tr key={m.month} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} text-slate-100`}>{MONTH_NAMES[m.month]}</td>
                      <td className={td}><span className={`rounded px-1.5 py-0.5 text-xs font-medium ${CLS_TONE[m.cls]}`}>{m.cls}</span></td>
                      <td className={`${td} text-right text-slate-300`}>{m.up}/{m.years} ({m.upRate.toFixed(0)}%)</td>
                      <td className={`${td} text-right ${tone(m.avg)}`}>{pct(m.avg)}</td>
                      <td className={`${td} text-right ${tone(m.median)}`}>{pct(m.median)}</td>
                      <td className={`${td} text-right text-slate-300`}>±{m.avgAbs.toFixed(2)}%</td>
                      <td className={`${td} text-right text-slate-300`}>{m.avgRange.toFixed(2)}%</td>
                      <td className={`${td} text-right text-emerald-400`}>{pct(m.best, 1)}</td>
                      <td className={`${td} text-right text-rose-400`}>{pct(m.worst, 1)}</td>
                      <td className={`${td} text-right text-slate-300`}>{m.dipDaysPerYear.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Month returns are close to close (last close of the month against the last close of the month before); the current month is left out until it ends. “Avg size” is the average move ignoring direction; “range” is the month’s highest close minus its lowest close, over the previous month’s close. A month needs {MIN_YEARS} years of data to be classified.</p>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Year</th>
                    {MONTH_NAMES.map((n) => <th key={n} className={`${th} text-right`}>{n}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[...new Set(ch.bars.map((b) => b.year))].reverse().map((y) => (
                    <tr key={y} className="border-t border-slate-800/70">
                      <td className={`${td} text-slate-100`}>{y}</td>
                      {MONTH_NAMES.map((_, m) => {
                        const b = ch.bars.find((x) => x.year === y && x.month === m);
                        return (
                          <td key={m} className={`${td} text-right text-slate-100`} style={b ? { background: heat(b.ret) } : undefined}>
                            {b ? pct(b.ret, 1) : <span className="text-slate-700">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>3-month season</th>
                    <th className={`${th} text-right`}>Years up</th>
                    <th className={`${th} text-right`}>Average</th>
                  </tr>
                </thead>
                <tbody>
                  {ch.windows.map((w) => (
                    <tr key={w.start} className="border-t border-slate-800/70">
                      <td className={`${td} text-slate-100`}>{w.label}</td>
                      <td className={`${td} text-right text-slate-300`}>{w.up}/{w.years} ({w.upRate.toFixed(0)}%)</td>
                      <td className={`${td} text-right ${tone(w.avg)}`}>{pct(w.avg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ───── Income ───── */}
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">{state.symbol} · {MONTHLY_GOAL_PCT}% a month from dip buys</h3>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
              <p>
                {MONTHLY_GOAL_PCT}% of {rupee(CAPITAL)} is <b>{rupee(GOAL)}</b> a month. With {rupee(PER_TRADE)} slots that takes{' '}
                {DIP_TARGETS.map((t) => `${hitsNeeded(t)} sales at +${t}%`).join(', ')} every month. Up to {SLOTS} lots can be open at once, one per slot.
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-400">
                {ENTRY_KINDS.map((k) => <li key={k.id}><b className="text-slate-300">{k.name}:</b> {k.rule(FALLS[0]).replace(`${FALLS[0]}%`, 'X%')}</li>)}
                <li>No stop-loss: every lot is held until a later day reaches its target: with “Daily high” it sells at the target price the first day the high gets there; with “Close” it sells at the close the first day the close is at or above the target (thinly traded ETFs print stray highs, so the close rule skips those). Slot sizing: the fund is {SLOTS} equal slots of {rupee(PER_TRADE)}; a buy takes one free slot&apos;s money (whole units) and its sale, profit included, goes back to that slot, so each slot compounds on its own. A signal that comes while every slot is in a lot is skipped. No brokerage, tax or slippage.</li>
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Pills label="Months to buy in" value={season} options={SEASONS} onChange={(v) => { setSeason(v); setPicked(null); }} />
              <Pills label="Sell when" value={fill} options={[{ id: 'high' as const, label: 'Daily high reaches target' }, { id: 'close' as const, label: 'Close reaches target' }]} onChange={(v) => { setFill(v); setPicked(null); }} />
              {season !== 'all' && <span className="text-xs text-amber-300">Months are classified from the whole history, so this filter uses knowledge of later years.</span>}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Pills label="Entry" value={kindFilter} options={[{ id: 'all' as const, label: `All ${ENTRY_KINDS.length} entries` }, ...ENTRY_KINDS.map((k) => ({ id: k.id, label: k.name }))]} onChange={(v) => { setKindFilter(v); setPicked(null); }} />
              <span className="text-xs text-slate-500">{sorted.length} versions</span>
            </div>
            <div className="max-h-[36rem] overflow-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Entry</th>
                    <th className={`${th} text-right`}>Fall</th>
                    <th className={`${th} text-right`}>Target</th>
                    <th className={`${th} text-right`}>Trades</th>
                    <th className={`${th} text-right`}>Skipped</th>
                    <th className={`${th} text-right`}>{sortBtn('goal', `Months ≥ ${rupee(GOAL)}`)}</th>
                    <th className={`${th} text-right`}>{sortBtn('sales', 'Sales a month (needed)')}</th>
                    <th className={`${th} text-right`}>Months with no sale</th>
                    <th className={`${th} text-right`}>{sortBtn('avg', 'Avg a month')}</th>
                    <th className={`${th} text-right`}>Median month</th>
                    <th className={`${th} text-right`}>{sortBtn('profit', 'Total profit')}</th>
                    <th className={`${th} text-right`}>Still open (P/L now)</th>
                    <th className={`${th} text-right`}>{sortBtn('maxDays', 'Avg / max days held')}</th>
                    <th className={`${th} text-right`}>{sortBtn('dip', 'Deepest dip held')}</th>
                    <th className={`${th} text-right`}>Most money in trades</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => {
                    const id = variantId(r.variant);
                    const on = sel && id === variantId(sel.variant);
                    return (
                      <tr key={id} onClick={() => setPicked(id)} className={`cursor-pointer border-t border-slate-800/70 ${on ? 'bg-emerald-500/10' : 'hover:bg-slate-900/50'}`}>
                        <td className={`${td} text-slate-100`}>{kindName(r.variant.kind)}</td>
                        <td className={`${td} text-right text-slate-300`}>−{r.variant.fall}%</td>
                        <td className={`${td} text-right text-slate-300`}>+{r.variant.target}%</td>
                        <td className={`${td} text-right text-slate-300`}>{r.taken}</td>
                        <td className={`${td} text-right text-slate-400`}>{r.skipped}</td>
                        <td className={`${td} text-right font-medium text-emerald-400`}>{r.goalMonths}/{r.months.length} ({r.months.length ? ((r.goalMonths / r.months.length) * 100).toFixed(0) : 0}%)</td>
                        <td className={`${td} text-right text-slate-300`}>{r.salesPerMonth.toFixed(1)} <span className="text-slate-500">({hitsNeeded(r.variant.target)})</span></td>
                        <td className={`${td} text-right text-slate-400`}>{r.emptyMonths}</td>
                        <td className={`${td} text-right ${tone(r.avgMonth)}`}>{rupee(r.avgMonth)} <span className="text-slate-500">({((r.avgMonth / CAPITAL) * 100).toFixed(2)}%)</span></td>
                        <td className={`${td} text-right text-slate-300`}>{rupee(r.medianMonth)}</td>
                        <td className={`${td} text-right ${tone(r.profit)}`}>{delta(r.profit)}</td>
                        <td className={`${td} text-right ${tone(r.unrealised)}`}>{r.open} {r.open ? `(${delta(r.unrealised)})` : ''}</td>
                        <td className={`${td} text-right text-slate-300`}>{r.avgDays.toFixed(0)} / {r.maxDays}</td>
                        <td className={`${td} text-right text-rose-400`}>{pct(r.worstDip, 1)}</td>
                        <td className={`${td} text-right text-slate-300`}>{rupee(r.maxDeployed)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Click a row to see its months, years and trades. “Deepest dip held” is the lowest daily low any lot saw while it was held, against its buy price. “Still open” lots have not reached their target yet; P/L now is at the last close.</p>

            {sel && <Selected r={sel} kindName={kindName} incomeYear={incomeYear} setIncomeYear={setIncomeYear} ledgerYear={ledgerYear} setLedgerYear={setLedgerYear} newestFirst={newestFirst} setNewestFirst={setNewestFirst} />}
          </section>
        </>
      )}
    </div>
  );
}

function Selected({ r, kindName, incomeYear, setIncomeYear, ledgerYear, setLedgerYear, newestFirst, setNewestFirst }: {
  r: DipResult;
  kindName: (k: string) => string;
  incomeYear: number | 'all';
  setIncomeYear: (y: number | 'all') => void;
  ledgerYear: number | 'all';
  setLedgerYear: (y: number | 'all') => void;
  newestFirst: boolean;
  setNewestFirst: (b: boolean) => void;
}) {
  const years = r.years.map((y) => y.year);
  const yearOpts = [{ id: 'all' as const, label: 'All' }, ...years.map((y) => ({ id: y, label: String(y) }))];
  const months = [...r.months].reverse().filter((m) => incomeYear === 'all' || m.month.startsWith(String(incomeYear)));
  const shownProfit = months.reduce((s, m) => s + m.profit, 0);
  const ledger = r.trades.map((t, i) => ({ t, n: i + 1 })).filter(({ t }) => ledgerYear === 'all' || t.buyDate.startsWith(String(ledgerYear)));
  if (newestFirst) ledger.reverse();
  const yearLine = r.years.map((y) => ({ year: String(y.year), end: y.end }));
  const v = r.variant;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-emerald-500/30 bg-slate-900/60 p-4">
        <div className="text-sm font-semibold text-slate-100">{kindName(v.kind)} · −{v.fall}% · sell at +{v.target}%</div>
        <p className="mt-1 text-sm text-slate-400">{ENTRY_KINDS.find((k) => k.id === v.kind)!.rule(v.fall)} Sell each lot when a later {v.fill === 'high' ? 'daily high' : 'close'} reaches +{v.target}%.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Tile k={`Months ≥ ${rupee(GOAL)}`} v={`${r.goalMonths}/${r.months.length}`} c="text-emerald-400" sub={`${r.profitMonths} months with any profit`} />
          <Tile k="Average a month" v={rupee(r.avgMonth)} c={tone(r.avgMonth)} sub={`${((r.avgMonth / CAPITAL) * 100).toFixed(2)}% of the fund`} />
          <Tile k="Trades closed at target" v={`${r.closed}/${r.taken}`} sub={`${r.skipped} skipped · ${r.open} still open`} />
          <Tile k="Days held (avg / median / max)" v={`${r.avgDays.toFixed(0)} / ${r.medianDays.toFixed(0)} / ${r.maxDays}`} />
          <Tile k="Most money in trades" v={rupee(r.maxDeployed)} sub={`${r.maxOpen} lots at once`} />
          <Tile k="Worst fall of the pool at market" v={pct(r.worstMarketDd, 1)} c="text-rose-400" sub={`deepest lot ${pct(r.worstDip, 1)}`} />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-sm font-medium text-slate-200">Year-end pool</div>
          <div className="mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={yearLine} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="year" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
                <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(x: number) => `₹${compact(x)}`} width={70} domain={['auto', 'auto']} />
                <ReferenceLine y={CAPITAL} stroke="var(--ink-4)" strokeDasharray="4 3" />
                <Tooltip contentStyle={{ fontSize: 12 }} formatter={(x) => [rupee(Number(x)), 'Year-end pool']} />
                <Line type="linear" dataKey="end" stroke="var(--g-500)" strokeWidth={2} dot isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="text-sm font-medium text-slate-200">Month-end pool</div>
          <div className="mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={r.months} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(x: number) => `₹${compact(x)}`} width={70} domain={['auto', 'auto']} />
                <ReferenceLine y={CAPITAL} stroke="var(--ink-4)" strokeDasharray="4 3" />
                <Tooltip contentStyle={{ fontSize: 12 }} formatter={(x, name) => [rupee(Number(x)), name === 'end' ? 'At cost' : 'At market']} />
                <Line type="linear" dataKey="end" stroke="var(--g-500)" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="linear" dataKey="endMarket" stroke="var(--ink-4)" strokeWidth={1} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs text-slate-500">Green: open lots at cost. Grey: open lots at the month-end close. Dashed: the starting fund.</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full whitespace-nowrap text-xs sm:text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th className={th}>Year</th>
              <th className={`${th} text-right`}>Bought</th>
              <th className={`${th} text-right`}>Skipped</th>
              <th className={`${th} text-right`}>Sold at target</th>
              <th className={`${th} text-right`}>Start of year</th>
              <th className={`${th} text-right`}>End of year</th>
              <th className={`${th} text-right`}>Profit</th>
              <th className={`${th} text-right`}>A month</th>
            </tr>
          </thead>
          <tbody>
            {r.years.map((y) => {
              const n = r.months.filter((m) => m.month.startsWith(String(y.year))).length;
              return (
                <tr key={y.year} className="border-t border-slate-800/70">
                  <td className={`${td} text-slate-100`}>{y.year}</td>
                  <td className={`${td} text-right text-slate-300`}>{y.bought}</td>
                  <td className={`${td} text-right text-slate-400`}>{y.skipped}</td>
                  <td className={`${td} text-right text-slate-300`}>{y.sold}</td>
                  <td className={`${td} text-right text-slate-300`}>{rupee(y.start)}</td>
                  <td className={`${td} text-right text-slate-300`}>{rupee(y.end)}</td>
                  <td className={`${td} text-right ${tone(y.profit)}`}>{delta(y.profit)}</td>
                  <td className={`${td} text-right ${tone(y.profit)}`}>{rupee(n ? y.profit / n : 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium text-slate-200">Month-by-month income</div>
        <Pills label="Year" value={incomeYear} options={yearOpts} onChange={setIncomeYear} />
        <p className="text-xs text-slate-500">
          {months.filter((m) => m.profit >= GOAL).length} of {months.length} months reached {rupee(GOAL)} · {months.filter((m) => m.sold === 0).length} with nothing sold · total {delta(shownProfit)} · {rupee(months.length ? shownProfit / months.length : 0)} a month.
        </p>
        <div className="max-h-96 overflow-auto rounded-xl border border-slate-800">
          <table className="w-full whitespace-nowrap text-xs sm:text-sm">
            <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
              <tr>
                <th className={th}>Month</th>
                <th className={`${th} text-right`}>Bought</th>
                <th className={`${th} text-right`}>Sold at target</th>
                <th className={`${th} text-right`}>Start of month</th>
                <th className={`${th} text-right`}>End of month</th>
                <th className={`${th} text-right`}>Income</th>
                <th className={`${th} text-right`}>% of fund</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={`border-t border-slate-800/70 ${m.profit >= GOAL ? 'bg-emerald-500/10' : ''}`}>
                  <td className={`${td} text-slate-100`}>{m.month}</td>
                  <td className={`${td} text-right text-slate-300`}>{m.bought}</td>
                  <td className={`${td} text-right text-slate-300`}>{m.sold}</td>
                  <td className={`${td} text-right text-slate-300`}>{rupee(m.start)}</td>
                  <td className={`${td} text-right text-slate-300`}>{rupee(m.end)}</td>
                  <td className={`${td} text-right ${tone(m.profit)}`}>{delta(m.profit)}</td>
                  <td className={`${td} text-right ${tone(m.profit)}`}>{((m.profit / CAPITAL) * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium text-slate-200">Trade ledger</div>
        <Pills label="Buy year" value={ledgerYear} options={yearOpts} onChange={setLedgerYear} />
        <p className="flex flex-wrap gap-3 text-xs text-slate-400">
          <span><span className="mr-1 inline-block h-3 w-3 rounded bg-emerald-500/30 align-middle" />target hit</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded bg-amber-400/30 align-middle" />skipped (no free slot)</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded bg-rose-500/30 align-middle" />still open</span>
        </p>
        <div className="max-h-[32rem] overflow-auto rounded-xl border border-slate-800">
          <table className="w-full whitespace-nowrap text-xs sm:text-sm">
            <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
              <tr>
                <th className={th}>#</th>
                <th className={th}><button type="button" onClick={() => setNewestFirst(!newestFirst)} className="hover:text-slate-100">Buy date {newestFirst ? '↓' : '↑'}</button></th>
                <th className={`${th} text-right`}>Buy price</th>
                <th className={`${th} text-right`}>Cash before</th>
                <th className={`${th} text-right`}>Invested</th>
                <th className={th}>Sell date</th>
                <th className={`${th} text-right`}>Days held</th>
                <th className={`${th} text-right`}>Deepest dip</th>
                <th className={`${th} text-right`}>Profit</th>
                <th className={th}>Exit condition</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map(({ t, n }) => (
                <tr key={n} className={`border-t border-slate-800/70 ${ROW_TONE[t.outcome]}`}>
                  <td className={`${td} text-slate-500`}>{n}</td>
                  <td className={`${td} text-slate-100`}>{t.buyDate}</td>
                  <td className={`${td} text-right text-slate-300`}>{inr(t.buyPrice)}</td>
                  <td className={`${td} text-right text-slate-400`}>{rupee(t.cashBefore)}</td>
                  <td className={`${td} text-right text-slate-300`}>{t.outcome === 'skipped' ? '–' : rupee(t.invested)}</td>
                  <td className={`${td} text-slate-300`}>{t.sellDate ?? '–'}</td>
                  <td className={`${td} text-right text-slate-300`}>{t.outcome === 'skipped' ? '–' : `${t.days}${t.calDays !== null ? ` (${t.calDays} cal)` : ''}`}</td>
                  <td className={`${td} text-right text-rose-400`}>{t.outcome === 'skipped' ? '–' : pct(t.worstDip, 1)}</td>
                  <td className={`${td} text-right ${tone(t.profit)}`}>{t.outcome === 'target' ? delta(t.profit) : '–'}</td>
                  <td className={`${td} text-slate-400`}>{t.outcome === 'target' ? `+${v.target}% target` : t.outcome === 'open' ? 'open, held (no stop)' : 'no free slot'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">Lots are bought in whole units at the signal-day close; lookback for “{HIGH_LOOKBACK}-day high” uses closes.</p>
      </div>
    </div>
  );
}
