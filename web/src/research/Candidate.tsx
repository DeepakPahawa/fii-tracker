// One research variant shown in the reference ★ ETF layout (Signals and Results tabs), so it can be checked trade by trade.
// The variant comes from the link: #/research/candidate?v=<encoded variant>.
import { useEffect, useMemo, useState } from 'react';
import { loadHistory, type HRow } from '../etf/analysis/history';
import StarredFlip, { type GroupStrategy } from '../etf/strategy/StarredFlip';
import { MARKET } from '../etf/strategy/poolEngine';
import { fwd10, reachFrom, summarize, type FlipSignal } from '../etf/strategy/stRsiFlip';
import { Ctx } from './indicators';
import { decode, describe, exitById, signalIdx, type Env, type Variant } from './variant';

interface CandSignal extends FlipSignal {
  rsiW: number | null;
  rsiM: number | null;
}

const fromHash = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('v');

export default function Candidate() {
  const [raw, setRaw] = useState(fromHash);
  const [market, setMarket] = useState<Ctx | null | undefined>(undefined);
  useEffect(() => {
    const on = () => setRaw(fromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    loadHistory(MARKET).then((rows) => setMarket(new Ctx(MARKET, rows)), () => setMarket(null));
  }, []);
  const v = useMemo(() => (raw ? decode(raw) : null), [raw]);

  if (!v)
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
        No variant chosen. Open one with the <span className="text-slate-200">Open</span> button on any Signal research table, e.g. the <a className="text-accent" href="#/research/leaderboard">Leaderboard</a>.
      </section>
    );
  if (market === undefined) return <p className="text-sm text-slate-400">Loading…</p>;
  return <CandidateStrategy key={raw} v={v} env={{ market }} />;
}

function CandidateStrategy({ v, env }: { v: Variant; env: Env }) {
  const strategy = useMemo<GroupStrategy<CandSignal>>(() => {
    const ctxs = new WeakMap<HRow[], Ctx>();
    const run = (rows: HRow[]) => {
      let c = ctxs.get(rows);
      if (!c) ctxs.set(rows, (c = new Ctx('', rows)));
      const rd = c.rsi('D', v.rsiLen).now;
      const rw = c.rsi('W', v.rsiLen).now;
      const rm = c.rsi('M', v.rsiLen).now;
      const f = c.ema('D', v.fast).now;
      const s = c.ema('D', v.slow).now;
      const signals: CandSignal[] = signalIdx(c, v, env).map((i) => ({ date: rows[i].d, price: rows[i].c, rsi: rd[i] ?? NaN, ema9: f[i]!, ema26: s[i]!, rsiW: rw[i], rsiM: rm[i], reach: reachFrom(rows, i), fwd10: fwd10(rows, i) }));
      return { signals, summary: summarize(signals) };
    };
    const d = describe(v);
    const x = exitById.get(v.exit)!;
    return {
      name: `Research candidate · ${d.entry}`,
      rule: (
        <>
          daily EMA {v.fast} crosses above EMA {v.slow}; {d.rsi}; filters: {d.filters}.
        </>
      ),
      note: (
        <>
          From Signal research. Its research exit is “{d.exit}”.{' '}
          {typeof x.rule === 'string' ? 'Results lists it among the standard exits below.' : 'Results compares the standard exits; this exit is scored on the research pages only.'} The RSI column is the daily RSI({v.rsiLen}).
        </>
      ),
      run,
      columns: [
        { head: `EMA ${v.fast} / ${v.slow}`, title: 'Daily EMA fast and slow on the signal day', cell: (s) => `${s.ema9.toFixed(2)} / ${s.ema26.toFixed(2)}` },
        { head: `Weekly RSI(${v.rsiLen})`, cell: (s) => (s.rsiW == null ? '–' : s.rsiW.toFixed(1)) },
        { head: `Monthly RSI(${v.rsiLen})`, cell: (s) => (s.rsiM == null ? '–' : s.rsiM.toFixed(1)) },
      ],
      pool: { engine: run, name: `${d.entry} · ${d.rsi}${v.filters.length ? ' + filters' : ''}`, title: 'Research candidate', pair: { fast: v.fast, slow: v.slow }, target: v.target },
    };
  }, [v, env]);
  return <StarredFlip strategy={strategy} />;
}
