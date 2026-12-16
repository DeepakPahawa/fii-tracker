import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadHistory, type HRow } from '../analysis/history';
import { CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { compact, inr, pct } from '../format';
import { STARRED, useEtfList } from './etfList';
import { DEFAULT_EXCLUDED, HIGH_PERFORMER_EXCLUDED, isDefaultExcluded, isExactlyExcluded, ADX_DAYS, ADX_MIN, VOL_DAYS, VOL_MIN, FILTER_COMBOS, MARKET, MARKET_SHORT_DAYS, UNDERLYING_DAYS, NO_FILTERS, anyFilter, TREND_DAYS, applyFilters, collectSignals, exitCondition, filterLabel, rulesFor, sameFilters, simulate, type ClassSizing, type DayPick, type Filters, DEFAULT_SLOTS, slotPct, type Sig, type SignalEngine, type EmaPair, type Outcome, type RuleId, type SymbolData } from './poolEngine';
import { CLASSES, CLASS_TARGET, DEFAULT_CLASS_SLOTS, classify, type SmartClass } from './smartClass';
import { Pills, tone } from './cells';
import { MONTH_MODES, barsOf, keepByMonth, monthModeRule, type MonthMode } from './bullishMonths';
import { MONTH_NAMES } from './characterEngine';
import { TARGETS } from './stRsiFlip';
import SlotPicker from './SlotPicker';
import { isBankingSector, useSectors } from './sector';

type State = { s: 'loading'; done: number; total: number } | { s: 'error'; message: string } | { s: 'done'; data: SymbolData[]; failed: string[] };

const OUTCOME: Record<Outcome, { label: string; cls: string }> = {
  target: { label: 'Target hit', cls: 'text-emerald-400' },
  stop: { label: 'Stop −2%', cls: 'text-rose-400' },
  time: { label: 'Day-15 exit', cls: 'text-amber-300' },
  ema: { label: 'EMA cross-down exit', cls: 'text-amber-300' },
  open: { label: 'Open', cls: 'text-slate-400' },
  skipped: { label: 'Skipped (no free slot)', cls: 'text-slate-600' },
};

/** Ledger row colour: green when the target was hit, yellow when skipped, red when the target was not reached (other exit or still open). */
const ROW_TONE = (o: Outcome) => (o === 'target' ? 'bg-emerald-500/10' : o === 'skipped' ? 'bg-amber-400/10' : 'bg-rose-500/10');

const rupee = (n: number) => `₹${inr(n, 0)}`;
const delta = (n: number) => `${n < 0 ? '−' : '+'}${inr(Math.abs(n), 0)}`;

/** ₹10 lakh pool simulation over every ★ ETF signal, for each exit rule: comparison, year-by-year growth and the full trade ledger. */
export interface PoolSource {
  /** Symbols to simulate (must include the NIFTYBEES benchmark for the market-regime filter). */
  symbols: string[];
  load: (symbol: string) => Promise<HRow[]>;
  /** ETFs excluded at the start; defaults to DEFAULT_EXCLUDED. */
  excluded?: string[];
}

/** The entry signal the pool trades; defaults to the EMA 9/26 cross + RSI. */
export interface PoolSignal {
  engine: SignalEngine;
  /** Short name, e.g. "EMA 9/26 + RSI". */
  name: string;
  /** Strategy name in the card title, e.g. "Multi-timeframe + volume". */
  title?: string;
  /** EMA pair of the entry, also used by the "EMA fast < EMA slow" exit; 9/26 when left out. */
  pair?: EmaPair;
  /** Profit target the tab opens on; +1% when left out. */
  target?: number;
  /** Targets the picker offers, highest first; TARGETS (+5% to +1%) when left out. */
  targets?: readonly number[];
  /** Exit rule the tab opens on; "hold until hit" when left out. */
  rule?: RuleId;
  /** ETFs excluded at the start; DEFAULT_EXCLUDED when left out. */
  excluded?: string[];
  /** Pick rules on each signal day: at most `perDay` buys, best `rank` first, and with `byCategory` no buy in a sector already held. */
  pick?: { perDay?: number; byCategory?: boolean; rank?: (s: Sig) => number; rule: ReactNode };
  /** Slots the tab opens on; DEFAULT_SLOTS when left out. */
  slots?: number;
}

/** `smart`: the Smart page — ETFs are graded First / Second / Third Class and each class owns its own number of the pool's slots. */
export default function PoolSim({ source, smart = false, signal }: { source?: PoolSource; smart?: boolean; signal?: PoolSignal } = {}) {
  const sigName = signal?.name ?? 'EMA 9/26 + RSI';
  const baseLabel = signal?.name ?? 'EMA + RSI';
  const etfs = useEtfList();
  const sectors = useSectors();
  const [state, setState] = useState<State>({ s: 'loading', done: 0, total: 0 });
  const [rule, setRule] = useState<RuleId>(signal?.rule ?? 'hold');
  const [capital, setCapital] = useState(1_000_000);
  const [target, setTarget] = useState(signal?.target ?? 1);
  const [excluded, setExcluded] = useState<Set<string>>(new Set(source?.excluded ?? signal?.excluded ?? DEFAULT_EXCLUDED));
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [samePeriod, setSamePeriod] = useState(true);
  const [slots, setSlots] = useState(signal?.slots ?? DEFAULT_SLOTS);
  const [year, setYear] = useState('');
  const [buyMonth, setBuyMonth] = useState('');
  const [monthMode, setMonthMode] = useState<MonthMode>('all');
  const [newestFirst, setNewestFirst] = useState(false);
  const [classSlots, setClassSlots] = useState<Record<SmartClass, number>>(DEFAULT_CLASS_SLOTS);

  const starred = useMemo(() => source?.symbols ?? etfs.filter((e) => STARRED.has(e.symbol)).map((e) => e.symbol), [etfs, source]);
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
            data.push({ symbol, rows: await (source?.load ?? loadHistory)(symbol) });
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

  const monthBarsBySymbol = useMemo(() => (state.s === 'done' ? barsOf(state.data) : new Map()), [state]);
  const everySig = useMemo(() => (state.s === 'done' ? collectSignals(state.data.filter((d) => !excluded.has(d.symbol)), state.data, signal?.engine, signal?.pair) : []), [state, excluded, signal]);
  const allSigs = useMemo(() => keepByMonth(everySig, monthBarsBySymbol, monthMode), [everySig, monthBarsBySymbol, monthMode]);
  // The benchmark average only exists from this day, so for a fair comparison every filter set can be run from it.
  const commonStart = useMemo(() => allSigs.find((s) => s.regimeOk != null)?.date ?? '', [allSigs]);
  const baseSigs = allSigs;
  const tableSigs = useMemo(() => (samePeriod && commonStart ? allSigs.filter((s) => s.date >= commonStart) : allSigs), [allSigs, samePeriod, commonStart]);
  // Until the sector list has loaded, the banking filter applies to no ETF and the underlying filter to every ETF.
  const isBanking = useMemo(() => (sym: string) => isBankingSector(sectors?.get(sym)?.sector), [sectors]);
  const sigs = useMemo(() => applyFilters(baseSigs, filters, VOL_MIN, isBanking), [baseSigs, filters, isBanking]);
  const toggle = (s: string) => setExcluded((p) => { const n = new Set(p); if (n.has(s)) n.delete(s); else n.add(s); return n; });
  const cap = capital > 0 ? capital : 1_000_000;
  const grades = useMemo(() => (smart && state.s === 'done' ? classify(state.data) : null), [smart, state]);
  const clsOf = (sym: string): SmartClass => grades?.get(sym)?.cls ?? 3;
  const sizing = useMemo<ClassSizing | undefined>(() => (grades ? { classOf: (sym) => grades.get(sym)?.cls ?? 3, slots: classSlots } : undefined), [grades, classSlots]);
  /** Slots in the pool: the picker's count, or on the Smart page the classes' slots together. */
  const totalSlots = smart ? CLASSES.reduce((a, c) => a + classSlots[c.id], 0) : slots;
  const sp = signal?.pick;
  // A sector not yet loaded counts as its own symbol, so the category rule never lets two buys of one ETF through.
  const pick = useMemo<DayPick | undefined>(() => (sp ? { perDay: sp.perDay, rank: sp.rank, groupOf: sp.byCategory ? (sym) => sectors?.get(sym)?.sector ?? sym : undefined } : undefined), [sp, sectors]);
  const results = useMemo(() => rulesFor(target, signal?.pair).map((r) => ({ rule: r, res: simulate(sigs, r.id, cap, target, slots, sizing, pick) })), [sigs, cap, target, slots, sizing, pick]);
  const cur = results.find((r) => r.rule.id === rule)!;
  const filterRows = useMemo(
    () => FILTER_COMBOS.map((f) => { const kept = applyFilters(tableSigs, f, VOL_MIN, isBanking); return { f, res: simulate(kept, rule, cap, target, slots, sizing, pick), kept: kept.length }; }),
    [tableSigs, rule, cap, target, slots, sizing, pick, isBanking],
  );
  const toggleFilter = (k: keyof Filters) => setFilters((p) => ({ ...p, [k]: !p[k] }));
  const res = cur.res;

  /** One row per month: trades sold in it, the month-end pool and its change (open trades at cost, so the change is the profit booked). */
  const monthly = useMemo(() => {
    const sold = new Map<string, { sold: number; targets: number }>();
    for (const t of res.trades) {
      if (!t.exitDate || t.outcome === 'skipped' || t.outcome === 'open') continue;
      const k = t.exitDate.slice(0, 7);
      const x = sold.get(k) ?? { sold: 0, targets: 0 };
      x.sold++;
      if (t.outcome === 'target') x.targets++;
      sold.set(k, x);
    }
    let prev = cap;
    return res.months.map((m) => {
      const row = { month: m.month, ...(sold.get(m.month) ?? { sold: 0, targets: 0 }), start: prev, end: m.end, pnl: m.end - prev, growth: (m.end / prev - 1) * 100 };
      prev = m.end;
      return row;
    });
  }, [res, cap]);
  const [monthYear, setMonthYear] = useState('');
  const monthRows = useMemo(() => [...monthly].filter((m) => !monthYear || m.month.startsWith(monthYear)).reverse(), [monthly, monthYear]);
  const monthSum = useMemo(() => {
    const won = monthRows.filter((m) => m.pnl > 0).length;
    const lost = monthRows.filter((m) => m.pnl < 0).length;
    const total = monthRows.reduce((a, m) => a + m.pnl, 0);
    return { won, lost, flat: monthRows.length - won - lost, total, avg: monthRows.length ? total / monthRows.length : 0 };
  }, [monthRows]);

  const traded = useMemo(() => {
    const m = new Map<string, { symbol: string; trades: number; targets: number; other: number; open: number; invested: number; pnl: number; days: number; closed: number; skipped: number }>();
    for (const t of res.trades) {
      const x = m.get(t.symbol) ?? { symbol: t.symbol, trades: 0, targets: 0, other: 0, open: 0, invested: 0, pnl: 0, days: 0, closed: 0, skipped: 0 };
      if (t.outcome === 'skipped') x.skipped++;
      else {
        x.trades++;
        x.invested += t.invested;
        if (t.outcome === 'open') x.open++;
        else {
          x.closed++;
          x.days += t.days ?? 0;
          x.pnl += t.pnl ?? 0;
          if (t.outcome === 'target') x.targets++;
          else x.other++;
        }
      }
      m.set(t.symbol, x);
    }
    return [...m.values()].sort((a, b) => b.pnl - a.pnl);
  }, [res]);

  const conditions = useMemo(() => {
    const m = new Map<Outcome, { n: number; days: number; ret: number; pnl: number }>();
    for (const t of res.trades) {
      if (t.outcome === 'skipped') continue;
      const x = m.get(t.outcome) ?? { n: 0, days: 0, ret: 0, pnl: 0 };
      x.n++;
      x.days += t.days ?? 0;
      x.ret += t.retPct ?? 0;
      x.pnl += t.pnl ?? 0;
      m.set(t.outcome, x);
    }
    return [...m.entries()].map(([k, x]) => ({ kind: k, ...x }));
  }, [res]);

  /** Smart page: trades, money and profit per class under the selected rule. */
  const byClass = useMemo(() => {
    if (!grades) return [];
    return CLASSES.map((c) => {
      const ts = res.trades.filter((t) => clsOf(t.symbol) === c.id);
      const taken = ts.filter((t) => t.outcome !== 'skipped');
      return {
        ...c,
        etfs: [...grades].filter(([sym, g]) => g.cls === c.id && !excluded.has(sym)).map(([sym]) => sym).sort(),
        trades: taken.length,
        targets: taken.filter((t) => t.outcome === 'target').length,
        open: taken.filter((t) => t.outcome === 'open').length,
        skipped: ts.length - taken.length,
        invested: taken.reduce((a, t) => a + t.invested, 0),
        pnl: taken.reduce((a, t) => a + (t.pnl ?? 0), 0),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grades, res, excluded]);

  const ledger = useMemo(() => {
    const l = res.trades.filter((t) => (!year || t.date.startsWith(year)) && (!buyMonth || t.date.slice(5, 7) === buyMonth));
    return newestFirst ? [...l].reverse() : l;
  }, [res, year, buyMonth, newestFirst]);
  /** The skipped signals in the ledger as if each had been taken (equal share of the pool that day, same exit rule). */
  const skippedIf = useMemo(() => {
    const xs = ledger.flatMap((t) => (t.ifTaken ? [t.ifTaken] : []));
    const sold = xs.filter((x) => x.pnl != null);
    return { n: xs.length, sold: sold.length, targets: xs.filter((x) => x.outcome === 'target').length, wins: sold.filter((x) => x.pnl! > 0).length, losses: sold.filter((x) => x.pnl! < 0).length, open: xs.length - sold.length, pnl: sold.reduce((a, x) => a + x.pnl!, 0) };
  }, [ledger]);

  const numInput = 'w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent';
  const th = 'px-2 py-2 sm:px-3';
  const td = 'px-2 py-1.5 sm:px-3';

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">★ Starred ETFs · {smart ? 'Smart · ' : ''}{signal?.title ? `${signal.title} · ` : ''}pool simulation</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-400">
          <li>Every {sigName} signal of the ★ ETFs becomes a buy at that day&apos;s close.</li>
          <li>The starting pool is split into {totalSlots} equal slots of {totalSlots ? slotPct(totalSlots) : '–'} ({rupee(totalSlots ? Math.floor(cap / totalSlots) : 0)} each){smart && <> (First Class {classSlots[1]} · Second {classSlots[2]} · Third {classSlots[3]}; a signal can only use a slot of its own class)</>}. A trade takes one free slot&apos;s whole money; when it sells, the proceeds go back to that same slot, profit included, and the slot is free for the next trade. At most {totalSlots} trades are open at once: a signal that comes while every slot is in a trade is skipped.</li>
          {sp && <li>{sp.rule}</li>}
          <li>{monthModeRule(monthMode)}</li>
          <li>Each slot keeps its own profit or loss, so the next trade in a slot that won is bigger.</li>
          <li>No brokerage, tax or slippage. “Target” is the daily high reaching the chosen +{target}%; stops and prices are assumed to fill exactly.</li>
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <label htmlFor="cap" className="text-slate-400">Starting pool ₹</label>
          <input id="cap" type="number" min={1000} step={100000} value={capital} onChange={(e) => setCapital(Number(e.target.value))} className={numInput} />
        </div>
        <div className="mt-3">
          {!smart && <SlotPicker value={slots} onChange={setSlots} />}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-slate-400">Months to trade</span>
          <Pills label="Months to trade" value={monthMode} options={MONTH_MODES} onChange={setMonthMode} />
          {state.s === 'done' && <span className="text-xs text-slate-500">{allSigs.length} of {everySig.length} signals in these months</span>}
        </div>
        {smart && (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-slate-400">Slots per class</span>
            {CLASSES.map((c) => (
              <label key={c.id} className="flex items-center gap-1.5 text-slate-300">
                {c.name}
                <input type="number" min={0} max={10} step={1} value={classSlots[c.id]} onChange={(e) => setClassSlots((p) => ({ ...p, [c.id]: Math.min(10, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))} className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-accent" />
              </label>
            ))}
            <span className="text-xs text-slate-500">e.g. First 3 · Second 2 · Third 1: six slots of {slotPct(6)}; at most 3 First Class trades are open at once, and a Third Class signal waits for the one Third Class slot.</span>
          </div>
        )}
      </section>

      <div role="group" aria-label="Profit target" className="inline-flex rounded-full border border-slate-700 p-0.5">
        {(signal?.targets ?? TARGETS).map((t) => (
          <button key={t} type="button" aria-pressed={target === t} onClick={() => setTarget(t)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${target === t ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}>+{t}% target</button>
        ))}
      </div>

      {state.s === 'done' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-400">Exclude ETFs from the simulation</span>
            <button type="button" aria-pressed={isDefaultExcluded(excluded)} onClick={() => setExcluded(new Set(DEFAULT_EXCLUDED))} className={`rounded-full border px-3 py-1 transition-colors ${isDefaultExcluded(excluded) ? 'chip-on border-transparent' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>Reset: drop the {DEFAULT_EXCLUDED.length} default ETFs</button>
            <button type="button" aria-pressed={isExactlyExcluded(excluded, HIGH_PERFORMER_EXCLUDED)} onClick={() => setExcluded(new Set(HIGH_PERFORMER_EXCLUDED))} title={`Drops ${HIGH_PERFORMER_EXCLUDED.join(', ')}`} className={`rounded-full border px-3 py-1 transition-colors ${isExactlyExcluded(excluded, HIGH_PERFORMER_EXCLUDED) ? 'chip-on border-transparent' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>High-performer ETFs: drop the {HIGH_PERFORMER_EXCLUDED.length}</button>
            <button type="button" aria-pressed={excluded.size === 0} onClick={() => setExcluded(new Set())} className={`rounded-full border px-3 py-1 transition-colors ${excluded.size === 0 ? 'chip-on border-transparent' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>Include all ETFs</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.data.map((d) => d.symbol).sort().map((s) => (
              <button key={s} type="button" aria-pressed={excluded.has(s)} onClick={() => toggle(s)} className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${excluded.has(s) ? 'border-rose-500/50 bg-rose-500/15 text-rose-300 line-through' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>{s}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{excluded.size ? `Excluded: ${[...excluded].sort().join(', ')} · ${sigs.length} signals left.` : `All ${sigs.length} signals included.`} The Signals sub-tab is not affected.</p>
        </section>
      )}

      {state.s === 'loading' && <p className="text-sm text-slate-400">Loading… {state.done}/{state.total} ETFs</p>}
      {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

      {state.s === 'done' && (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Exit rules compared <span className="font-normal text-slate-500">· click a row to see its tables below</span></h3>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Exit rule</th>
                    <th className={`${th} text-right`}>Final pool</th>
                    <th className={`${th} text-right`}>Total gain</th>
                    <th className={`${th} text-right`}>CAGR</th>
                    <th className={`${th} text-right`}>Worst drawdown</th>
                    <th className={`${th} text-right`}>Trades</th>
                    <th className={`${th} text-right`}>At target</th>
                    <th className={`${th} text-right`}>Other exits</th>
                    <th className={`${th} text-right`}>Still open</th>
                    <th className={`${th} text-right`}>Skipped</th>
                    <th className={`${th} text-right`}>Avg / max days held</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ rule: r, res: x }) => (
                    <tr key={r.id} onClick={() => setRule(r.id)} className={`cursor-pointer border-t border-slate-800/70 hover:bg-slate-900/50 ${r.id === rule ? 'bg-emerald-500/10' : ''}`} title={r.desc}>
                      <td className={`${td} text-slate-100`}>{r.id === rule ? '▶ ' : ''}{r.label}</td>
                      <td className={`${td} text-right font-medium text-slate-100`}>{rupee(x.final)}</td>
                      <td className={`${td} text-right ${tone(x.totalPct)}`}>{pct(x.totalPct, 1)}</td>
                      <td className={`${td} text-right font-medium ${tone(x.cagr)}`}>{pct(x.cagr, 1)}</td>
                      <td className={`${td} text-right ${tone(x.maxDrawdown)}`}>{pct(x.maxDrawdown, 1)}</td>
                      <td className={`${td} text-right text-slate-300`}>{x.taken}</td>
                      <td className={`${td} text-right text-emerald-400`}>{x.targets}</td>
                      <td className={`${td} text-right text-amber-300`}>{x.otherExits}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.open}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.skipped}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.avgDays.toFixed(1)} / {x.maxDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">
              Worst drawdown is the biggest fall of the pool from a peak, with open trades valued at each day&apos;s close. “Skip the never-hit trades” uses hindsight (it drops trades you could only identify afterwards), so it is a best case, not a rule you can follow.
              {state.failed.length > 0 && ` No history for ${state.failed.join(', ')}.`}
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Entry filters compared <span className="font-normal text-slate-500">· exit rule “{cur.rule.label}” · click a row to apply that filter set to the tables below</span></h3>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {([['regime', `Market regime: ${MARKET} > ${TREND_DAYS}-day avg`], ['trend', `ETF trend: close > own ${TREND_DAYS}-day avg`], ['adx', `ADX(${ADX_DAYS}) > ${ADX_MIN}`], ['volume', `Volume ≥ ${VOL_MIN}× ${VOL_DAYS}-day avg`], ['bankMarket', `Banking ETFs: ${MARKET} > ${MARKET_SHORT_DAYS}-day avg`], ['underlying', `Other ETFs: underlying > ${UNDERLYING_DAYS}-day avg`]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filters[k]} onClick={() => toggleFilter(k)} className={`rounded-full border px-3 py-1 text-xs transition-colors ${filters[k] ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>{label}</button>
              ))}
              <label className="flex items-center gap-1.5 text-xs text-slate-400">
                <input type="checkbox" checked={samePeriod} onChange={(e) => setSamePeriod(e.target.checked)} />
                Same period for every row{commonStart ? ` (from ${commonStart})` : ''}
              </label>
              <span className="text-xs text-slate-500">Active: {filterLabel(filters, baseLabel)} · {sigs.length} of {baseSigs.length} signals pass (tables below use full history)</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Filters on top of {sigName}</th>
                    <th className={`${th} text-right`}>Signals passing</th>
                    <th className={`${th} text-right`}>Final pool</th>
                    <th className={`${th} text-right`}>CAGR</th>
                    <th className={`${th} text-right`}>Worst drawdown</th>
                    <th className={`${th} text-right`}>Trades</th>
                    <th className={`${th} text-right`}>At target</th>
                    <th className={`${th} text-right`}>Other exits</th>
                    <th className={`${th} text-right`}>Still open</th>
                    <th className={`${th} text-right`}>Skipped</th>
                    <th className={`${th} text-right`}>Avg / max days held</th>
                  </tr>
                </thead>
                <tbody>
                  {filterRows.map(({ f, res: x, kept }) => {
                    const on = sameFilters(f, filters);
                    return (
                      <tr key={filterLabel(f, baseLabel)} onClick={() => setFilters(f)} className={`cursor-pointer border-t border-slate-800/70 hover:bg-slate-900/50 ${on ? 'bg-emerald-500/10' : ''}`}>
                        <td className={`${td} text-slate-100`}>{on ? '▶ ' : ''}{filterLabel(f, baseLabel)}</td>
                        <td className={`${td} text-right text-slate-300`}>{kept}</td>
                        <td className={`${td} text-right font-medium text-slate-100`}>{rupee(x.final)}</td>
                        <td className={`${td} text-right font-medium ${tone(x.cagr)}`}>{pct(x.cagr, 1)}</td>
                        <td className={`${td} text-right ${tone(x.maxDrawdown)}`}>{pct(x.maxDrawdown, 1)}</td>
                        <td className={`${td} text-right text-slate-300`}>{x.taken}</td>
                        <td className={`${td} text-right text-emerald-400`}>{x.targets}</td>
                        <td className={`${td} text-right text-amber-300`}>{x.otherExits}</td>
                        <td className={`${td} text-right font-medium text-slate-300`}>{x.open}</td>
                        <td className={`${td} text-right text-slate-400`}>{x.skipped}</td>
                        <td className={`${td} text-right text-slate-400`}>{x.avgDays.toFixed(1)} / {x.maxDays}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">
              Each filter is read on the signal day, using only data up to that day. A signal without enough history for a filter (under {TREND_DAYS} bars for the averages, under {2 * ADX_DAYS} for ADX, or zero / missing volume) is dropped when that filter is on. The benchmark file starts in Nov 2016, so its {TREND_DAYS}-day average exists only from {commonStart || 'mid-2017'}; “Same period” runs every row from that day so the CAGRs compare like for like. “Banking: market {MARKET_SHORT_DAYS}-day” drops a Banking-sector ETF&apos;s signal when {MARKET} closes at or below its {MARKET_SHORT_DAYS}-day average that day; signals of other sectors are never dropped by it. “Others: underlying {UNDERLYING_DAYS}-day” drops the signal of every ETF outside Banking when its underlying index or asset is at or below its {UNDERLYING_DAYS}-day average that day; the underlying is read from the ETF&apos;s own end-of-day NAV, which follows the index or metal price without the exchange premium or discount, so Nifty ETFs are measured on Nifty, gold ETFs on gold and IT ETFs on Nifty IT. The exit rule above follows the one selected in “Exit rules compared”.
            </p>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h3 className="text-base font-semibold text-slate-100">{cur.rule.label}{anyFilter(filters) && <span className="font-normal text-slate-400"> · filters: {filterLabel(filters, baseLabel)}</span>}</h3>
            <p className="mt-1 text-sm text-slate-400">{cur.rule.desc}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                ['Starting pool', rupee(cap), 'text-slate-100'],
                ['Final pool', rupee(res.final), 'text-slate-100'],
                ['Total gain', pct(res.totalPct, 1), tone(res.totalPct)],
                ['CAGR', pct(res.cagr, 1), tone(res.cagr)],
                ['Worst drawdown', pct(res.maxDrawdown, 1), tone(res.maxDrawdown)],
                ['Trades · skipped · open', `${res.taken} · ${res.skipped} · ${res.open}`, 'text-slate-100'],
              ].map(([k, v, c]) => (
                <div key={k} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="text-xs text-slate-500">{k}</div>
                  <div className={`mt-1 text-lg font-semibold ${c}`}>{v}</div>
                </div>
              ))}
            </div>
          </section>

          {smart && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-100">Classes traded <span className="font-normal text-slate-500">· graded by max trading days to +{CLASS_TARGET}% over each ETF&apos;s full history</span></h3>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400">
                    <tr>
                      <th className={th}>Class</th>
                      <th className={th}>ETFs</th>
                      <th className={`${th} text-right`}>Slots</th>
                      <th className={`${th} text-right`}>Trades taken</th>
                      <th className={`${th} text-right`}>Closed at target</th>
                      <th className={`${th} text-right`}>Still open</th>
                      <th className={`${th} text-right`}>Signals skipped</th>
                      <th className={`${th} text-right`}>Money invested (total)</th>
                      <th className={`${th} text-right`}>Profit / loss</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byClass.map((c) => (
                      <tr key={c.id} className="border-t border-slate-800/70">
                        <td className={`${td} text-slate-100`}>{c.name} <span className="text-slate-500">({c.range})</span></td>
                        <td className={`${td} whitespace-normal text-slate-400`}>{c.etfs.join(', ') || '–'}</td>
                        <td className={`${td} text-right text-slate-300`}>{classSlots[c.id]} {classSlots[c.id] === 1 ? 'slot' : 'slots'}</td>
                        <td className={`${td} text-right text-slate-300`}>{c.trades}</td>
                        <td className={`${td} text-right text-emerald-400`}>{c.targets}</td>
                        <td className={`${td} text-right text-slate-400`}>{c.open}</td>
                        <td className={`${td} text-right text-slate-400`}>{c.skipped}</td>
                        <td className={`${td} text-right text-slate-300`}>{rupee(c.invested)}</td>
                        <td className={`${td} text-right font-medium ${tone(c.pnl)}`}>{delta(c.pnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">ETFs traded <span className="font-normal text-slate-500">· {traded.length} ETFs{excluded.size ? ` (excluded: ${[...excluded].sort().join(', ')})` : ''}</span></h3>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>ETF</th>
                    <th className={th}>Sector</th>
                    <th className={`${th} text-right`}>Trades taken</th>
                    <th className={`${th} text-right`}>Closed at target</th>
                    <th className={`${th} text-right`}>Other exits</th>
                    <th className={`${th} text-right`}>Still open</th>
                    <th className={`${th} text-right`}>Signals skipped</th>
                    <th className={`${th} text-right`}>Money invested (total)</th>
                    <th className={`${th} text-right`}>Avg days held</th>
                    <th className={`${th} text-right`}>Profit / loss</th>
                  </tr>
                </thead>
                <tbody>
                  {traded.map((x) => (
                    <tr key={x.symbol} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} font-medium text-emerald-300`}><span className="mr-1 text-amber-400">★</span>{x.symbol}</td>
                      <td className={`${td} text-slate-400`}>{sectors?.get(x.symbol)?.sector ?? '–'}</td>
                      <td className={`${td} text-right text-slate-300`}>{x.trades}</td>
                      <td className={`${td} text-right text-emerald-400`}>{x.targets}</td>
                      <td className={`${td} text-right text-amber-300`}>{x.other}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.open}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.skipped}</td>
                      <td className={`${td} text-right text-slate-400`}>{rupee(x.invested)}</td>
                      <td className={`${td} text-right text-slate-400`}>{x.closed ? (x.days / x.closed).toFixed(1) : '–'}</td>
                      <td className={`${td} text-right font-medium ${tone(x.pnl)}`}>{delta(x.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Exit conditions <span className="font-normal text-slate-500">· what made each trade sell under “{cur.rule.label}”</span></h3>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Exit</th>
                    <th className={th}>Condition</th>
                    <th className={`${th} text-right`}>Trades</th>
                    <th className={`${th} text-right`}>Avg days held</th>
                    <th className={`${th} text-right`}>Avg return</th>
                    <th className={`${th} text-right`}>Profit / loss</th>
                  </tr>
                </thead>
                <tbody>
                  {conditions.map((c) => (
                    <tr key={c.kind} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} ${OUTCOME[c.kind].cls}`}>{OUTCOME[c.kind].label}</td>
                      <td className={`${td} text-slate-300`}>{exitCondition(c.kind, target, undefined, signal?.pair)}</td>
                      <td className={`${td} text-right text-slate-300`}>{c.n}</td>
                      <td className={`${td} text-right text-slate-400`}>{c.kind === 'open' ? '–' : (c.days / c.n).toFixed(1)}</td>
                      <td className={`${td} text-right ${c.kind === 'open' ? 'text-slate-600' : tone(c.ret)}`}>{c.kind === 'open' ? '–' : pct(c.ret / c.n, 2)}</td>
                      <td className={`${td} text-right ${c.kind === 'open' ? 'text-slate-600' : tone(c.pnl)}`}>{c.kind === 'open' ? '–' : delta(c.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">The same condition is written against every trade in the ledger below (“Exit condition” column).</p>
          </section>


          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">Year-end pool and growth</h3>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="h-72 w-full">
                <ResponsiveContainer>
                  <ComposedChart data={res.years.map((y) => ({ year: String(y.year), end: y.end, cagr: y.cagr }))} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="year" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
                    <YAxis yAxisId="pool" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v: number) => `₹${compact(v)}`} width={70} />
                    <YAxis yAxisId="pct" orientation="right" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v: number) => `${v}%`} width={48} />
                    <ReferenceLine yAxisId="pct" y={0} stroke="var(--ink-4)" />
                    <Tooltip
                      cursor={{ stroke: 'var(--ink-4)' }}
                      contentStyle={{ fontSize: 12 }}
                      formatter={(v, name) => (name === 'End-of-year pool' ? [rupee(Number(v)), name] : [pct(Number(v), 1), name])}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)' }} />
                    <Line yAxisId="pool" type="linear" dataKey="end" name="End-of-year pool" stroke="var(--g-500)" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                    <Line yAxisId="pct" type="linear" dataKey="cagr" name="CAGR so far" stroke="var(--s-500)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-xs text-slate-500">Solid green line: pool at year end (left axis). Dashed line: CAGR so far (right axis).</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="mb-2 text-xs font-medium text-slate-300">Month-end pool</div>
              <div className="h-60 w-full">
                <ResponsiveContainer>
                  <LineChart data={res.months} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} minTickGap={24} />
                    <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v: number) => `₹${compact(v)}`} width={70} domain={['auto', 'auto']} />
                    <ReferenceLine y={cap} stroke="var(--ink-4)" strokeDasharray="4 3" />
                    <Tooltip cursor={{ stroke: 'var(--ink-4)' }} contentStyle={{ fontSize: 12 }} formatter={(v) => [rupee(Number(v)), 'Month-end pool']} />
                    <Line type="linear" dataKey="end" name="Month-end pool" stroke="var(--g-500)" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-xs text-slate-500">Pool at the end of every month, open trades at cost. Dashed line: the starting pool.</p>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Year</th>
                    <th className={`${th} text-right`}>Signals</th>
                    <th className={`${th} text-right`}>Trades taken</th>
                    <th className={`${th} text-right`}>Skipped</th>
                    <th className={`${th} text-right`}>Closed at target</th>
                    <th className={`${th} text-right`}>Other exits</th>
                    <th className={`${th} text-right`}>Start of year</th>
                    <th className={`${th} text-right`}>End of year</th>
                    <th className={`${th} text-right`}>Profit / loss</th>
                    <th className={`${th} text-right`}>Growth</th>
                    <th className={`${th} text-right`}>CAGR so far</th>
                  </tr>
                </thead>
                <tbody>
                  {res.years.map((y) => (
                    <tr key={y.year} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} text-slate-100`}>{y.year}{y.year === new Date().getFullYear() ? ' (to date)' : ''}</td>
                      <td className={`${td} text-right text-slate-300`}>{y.signals}</td>
                      <td className={`${td} text-right text-slate-300`}>{y.taken}</td>
                      <td className={`${td} text-right text-slate-400`}>{y.skipped}</td>
                      <td className={`${td} text-right text-emerald-400`}>{y.targets}</td>
                      <td className={`${td} text-right text-amber-300`}>{y.otherExits}</td>
                      <td className={`${td} text-right text-slate-400`}>{rupee(y.start)}</td>
                      <td className={`${td} text-right font-medium text-slate-100`}>{rupee(y.end)}</td>
                      <td className={`${td} text-right ${tone(y.pnl)}`}>{delta(y.pnl)}</td>
                      <td className={`${td} text-right font-medium ${tone(y.growth)}`}>{pct(y.growth, 1)}</td>
                      <td className={`${td} text-right text-slate-300`}>{pct(y.cagr, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Profit is counted in the year a trade sells; trades still open count at cost. Closed-at-target plus other exits can differ slightly from trades taken because a trade can sell in a later year.</p>
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <h3 className="text-sm font-semibold text-slate-100">Month-by-month income</h3>
              <label htmlFor="my" className="text-slate-400">Year</label>
              <select id="my" value={monthYear} onChange={(e) => setMonthYear(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent">
                <option value="">All years</option>
                {res.years.map((y) => (
                  <option key={y.year} value={y.year}>{y.year}</option>
                ))}
              </select>
              <span className="text-xs text-slate-500">
                {monthRows.length} months: {monthSum.won} with a profit, {monthSum.lost} with a loss, {monthSum.flat} with nothing sold · total <span className={tone(monthSum.total)}>{delta(monthSum.total)}</span> · average <span className={tone(monthSum.avg)}>{delta(monthSum.avg)}</span> a month
              </span>
            </div>
            <div className="max-h-[28rem] overflow-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Month</th>
                    <th className={`${th} text-right`}>Trades sold</th>
                    <th className={`${th} text-right`}>Closed at target</th>
                    <th className={`${th} text-right`}>Start of month</th>
                    <th className={`${th} text-right`}>End of month</th>
                    <th className={`${th} text-right`}>Profit / loss</th>
                    <th className={`${th} text-right`}>Growth</th>
                  </tr>
                </thead>
                <tbody>
                  {monthRows.map((m, i) => (
                    <tr key={m.month} className={`border-t hover:bg-slate-900/50 ${i > 0 && monthRows[i - 1].month.slice(0, 4) !== m.month.slice(0, 4) ? 'border-slate-600' : 'border-slate-800/70'}`}>
                      <td className={`${td} text-slate-100`}>{m.month}</td>
                      <td className={`${td} text-right text-slate-300`}>{m.sold}</td>
                      <td className={`${td} text-right text-emerald-400`}>{m.targets}</td>
                      <td className={`${td} text-right text-slate-400`}>{rupee(m.start)}</td>
                      <td className={`${td} text-right font-medium text-slate-100`}>{rupee(m.end)}</td>
                      <td className={`${td} text-right ${tone(m.pnl)}`}>{delta(m.pnl)}</td>
                      <td className={`${td} text-right ${tone(m.growth)}`}>{pct(m.growth, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Income is the profit or loss of the trades that sold in that month (open trades count at cost), so it is the change in the month-end pool. Newest month first.</p>
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <h3 className="text-sm font-semibold text-slate-100">Trade ledger</h3>
              <label htmlFor="ly" className="text-slate-400">Buy year</label>
              <select id="ly" value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent">
                <option value="">All years</option>
                {res.years.map((y) => (
                  <option key={y.year} value={y.year}>{y.year}</option>
                ))}
              </select>
              <label htmlFor="lm" className="text-slate-400">Buy month</label>
              <select id="lm" value={buyMonth} onChange={(e) => setBuyMonth(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-accent">
                <option value="">All months</option>
                {MONTH_NAMES.map((n, i) => (
                  <option key={n} value={String(i + 1).padStart(2, '0')}>{n}</option>
                ))}
              </select>
              <span className="text-xs text-slate-500">{ledger.length} signals</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-emerald-500/40 bg-emerald-500/20" />Target hit</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-amber-400/40 bg-amber-400/20" />Skipped (no free slot, or a pick rule)</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-rose-500/40 bg-rose-500/20" />Target not reached (other exit or still open)</span>
              <span className="flex items-center gap-1.5"><span className="font-medium text-amber-300">₹ in yellow</span>a skipped signal as if taken: an equal share of the pool that day (pool before ÷ slots), sold by the same exit rule; not counted in the pool or any total</span>
            </div>
            {skippedIf.n > 0 && (
              <p className="text-xs text-slate-400">
                Skipped signals if taken: <span className="text-amber-300">{skippedIf.n}</span> signals · {skippedIf.targets} at target · {skippedIf.wins} with a profit · {skippedIf.losses} with a loss · {skippedIf.open} still open · profit / loss of the sold ones <span className="font-medium text-amber-300">{delta(skippedIf.pnl)}</span>
              </p>
            )}
            <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>#</th>
                    <th className={th}>
                      <button type="button" onClick={() => setNewestFirst(!newestFirst)} className="hover:text-slate-100">Buy date {newestFirst ? '↓' : '↑'}</button>
                    </th>
                    <th className={th}>ETF</th>
                    <th className={`${th} text-right`}>Buy price</th>
                    <th className={`${th} text-right`}>Pool before</th>
                    <th className={`${th} text-right`}>Invested</th>
                    <th className={`${th} text-right`} title="Invested ÷ pool before. Each trade takes its own slot’s money, so this drifts from the slot share as slots win or lose by different amounts.">% of pool</th>
                    <th className={th}>Sell date</th>
                    <th className={`${th} text-right`}>Days held</th>
                    <th className={`${th} text-right`}>Return</th>
                    <th className={`${th} text-right`}>Sell value</th>
                    <th className={`${th} text-right`}>Profit / loss</th>
                    <th className={th}>Exit condition</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((t) => {
                    // A skipped signal shows how it would have gone if taken, in yellow.
                    const h = t.ifTaken;
                    const y = 'text-amber-300';
                    const v = h ?? t;
                    return (
                      <tr key={`${t.date}-${t.symbol}`} className={`border-t border-slate-800/70 ${ROW_TONE(t.outcome)} hover:brightness-125`}>
                        <td className={`${td} text-slate-500`}>{t.n || '–'}</td>
                        <td className={`${td} text-slate-100`}>{t.date}</td>
                        <td className={`${td} font-medium text-emerald-300`}><span className="mr-1 text-amber-400">★</span>{t.symbol}</td>
                        <td className={`${td} text-right text-slate-300`}>{inr(t.price)}</td>
                        <td className={`${td} text-right text-slate-400`}>{inr(t.poolBefore, 0)}</td>
                        <td className={`${td} text-right ${h ? y : 'text-slate-300'}`}>{v.invested ? inr(v.invested, 0) : '–'}</td>
                        <td className={`${td} text-right ${h ? y : 'text-slate-400'}`}>{v.invested ? `${((v.invested / t.poolBefore) * 100).toFixed(1)}%` : '–'}</td>
                        <td className={`${td} ${h ? y : 'text-slate-400'}`}>{v.exitDate ?? '–'}</td>
                        <td className={`${td} text-right ${h ? y : 'text-slate-400'}`}>{v.days ?? '–'}</td>
                        <td className={`${td} text-right ${v.retPct == null ? 'text-slate-600' : h ? y : tone(v.retPct)}`}>{v.retPct == null ? '–' : pct(v.retPct, 1)}</td>
                        <td className={`${td} text-right ${h ? y : 'text-slate-300'}`}>{v.sellValue == null ? '–' : inr(v.sellValue, 0)}</td>
                        <td className={`${td} text-right ${v.pnl == null ? 'text-slate-600' : h ? `font-medium ${y}` : tone(v.pnl)}`}>{v.pnl == null ? '–' : delta(v.pnl)}</td>
                        <td className={`${td} text-slate-400`}>{h ? <>{t.condition} · <span className={y}>if taken: {h.condition}</span></> : t.condition ?? '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
