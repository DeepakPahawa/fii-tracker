import { useEffect, useState } from 'react';
import type { HRow } from '../analysis/history';
import PoolSim, { type PoolSource } from './PoolSim';

interface Daily {
  source: string;
  missing: string[];
  symbols: Record<string, { d: string[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] }>;
}

type State = { s: 'loading' } | { s: 'error'; message: string } | { s: 'done'; daily: Daily; source: PoolSource };

const toRows = (x: Daily['symbols'][string]): HRow[] =>
  x.d.map((d, i) => ({ d, t: Date.parse(d), o: x.o[i], h: x.h[i], l: x.l[i], c: x.c[i], v: x.v[i], nav: NaN, raw: NaN, p: NaN, pr: NaN, nr: NaN, gap: 0 }));

/** EMA 9/26 cross + RSI(14) > 50 strategy on the ★ ETFs, run on Kite daily candles (backtest-lab data_store, scripts/ema_rsi_export.py). */
export default function EmaRsiPage() {
  const [state, setState] = useState<State>({ s: 'loading' });

  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/ema-rsi/etf-daily.json`, { signal: ctl.signal, cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<Daily>) : Promise.reject(new Error(`Could not load ETF data (${r.status}). Run scripts/ema_rsi_export.py.`))))
      .then((daily) => {
        const cache = new Map<string, HRow[]>();
        const source: PoolSource = {
          symbols: Object.keys(daily.symbols),
          excluded: [],
          load: async (symbol) => {
            const hit = cache.get(symbol);
            if (hit) return hit;
            const rows = toRows(daily.symbols[symbol]);
            cache.set(symbol, rows);
            return rows;
          },
        };
        setState({ s: 'done', daily, source });
      })
      .catch((e) => !ctl.signal.aborted && setState({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => ctl.abort();
  }, []);

  const link = 'text-emerald-400 underline-offset-2 hover:text-emerald-300 hover:underline';
  const syms = state.s === 'done' ? Object.values(state.daily.symbols) : [];
  const first = syms.length ? syms.map((x) => x.d[0]).sort()[0] : '';
  const last = syms.length ? syms.map((x) => x.d[x.d.length - 1]).sort().pop()! : '';

  return (
    <div className="min-h-screen bg-slate-950 font-mono text-slate-200">
      <div className="mx-auto w-full max-w-[1500px] space-y-4 px-4 py-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100">EMA 9/26 + RSI Strategy</h1>
            <p className="mt-0.5 text-sm text-slate-400">
              Buy at the close when EMA 9 crosses above EMA 26 with RSI(14) &gt; 50 — ★ ETFs, exit rules, filters and a pooled-capital simulation.
            </p>
          </div>
          <nav className="flex gap-4 text-sm">
            <a href="#/strategy" className={link}>Strategy Tester →</a>
            <a href="#/btst" className={link}>BTST →</a>
            <a href="#/etf" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">← ETF Tracker</a>
            <a href="#/" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">FII Tracker</a>
          </nav>
        </header>

        {state.s === 'loading' && <p className="text-sm text-slate-400">Loading Kite daily candles…</p>}
        {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}
        {state.s === 'done' && (
          <>
            <p className="text-xs text-slate-500">
              Data: Kite Connect daily candles from backtest-lab (<code>data_store/candles/NSE/EQUITY/&lt;SYMBOL&gt;/1D.parquet</code>) · {syms.length} ETFs · {first} → {last}
              {state.daily.missing.length > 0 && ` · no data for ${state.daily.missing.join(', ')}`}. Days with no trade are absent from Kite&apos;s feed, and prices are not split-adjusted.
            </p>
            <PoolSim source={state.source} />
          </>
        )}
      </div>
    </div>
  );
}
