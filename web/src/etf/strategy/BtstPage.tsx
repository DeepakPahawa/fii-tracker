import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { compact, inr, pct } from '../format';
import { tone } from './cells';
import { useVoLimit } from './volumeOsc';
import { VoBadge, VoBucketTable, VoLimitPicker } from './VoPanels';
import { STRATEGIES, simulate, type BtstData, type ExitMode, type StrategyKey } from './btstEngine';

const UNIVERSES = [50, 100, 200, 250];
const PAGE = 200;
const rupee = (n: number) => `${n < 0 ? '−' : ''}₹${inr(Math.abs(n), 0)}`;

type State = { s: 'loading' } | { s: 'error'; message: string } | { s: 'done'; data: BtstData };

/** BTST strategies on the most-traded NSE stocks: buy at the close on a strong-momentum day, sell the next session. */
export default function BtstPage() {
  const [state, setState] = useState<State>({ s: 'loading' });
  const [strategy, setStrategy] = useState<StrategyKey>('C');
  const [topN, setTopN] = useState(250);
  const [capital, setCapital] = useState(1_000_000);
  const [mode, setMode] = useState<ExitMode>('open');
  const [targetPct, setTargetPct] = useState(1);
  const [slPct, setSlPct] = useState(1.5);
  const [costPct, setCostPct] = useState(0.35);
  const [maxPer, setMaxPer] = useState(20);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [year, setYear] = useState('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [voOn, setVoOn] = useState(false);
  const [voLimit] = useVoLimit();

  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${import.meta.env.BASE_URL}data/btst/signals.json`, { signal: ctl.signal, cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<BtstData>) : Promise.reject(new Error(`Could not load BTST data (${r.status}).`))))
      .then((data) => setState({ s: 'done', data }))
      .catch((e) => !ctl.signal.aborted && setState({ s: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => ctl.abort();
  }, []);

  const cap = capital > 0 ? capital : 1_000_000;
  const res = useMemo(
    () => (state.s === 'done' ? simulate(state.data, { strategy, topN, capital: cap, targetPct, slPct, mode, costPct, maxPerTradePct: maxPer, days, voMin: voOn ? voLimit : null }) : null),
    [state, strategy, topN, cap, targetPct, slPct, mode, costPct, maxPer, days, voOn, voLimit],
  );
  const all = useMemo(() => {
    if (!res) return [];
    const s = q.trim().toUpperCase();
    return res.trades.filter((t) => (year === 'all' || t.buyDate.startsWith(year)) && (!s || t.symbol.includes(s))).reverse();
  }, [res, year, q]);
  useEffect(() => setShown(PAGE), [strategy, topN, year, q, mode, days, voOn]);

  const th = 'px-2 py-2 sm:px-3';
  const td = 'px-2 py-1.5 sm:px-3';
  const num = 'w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500';
  const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'}`;
  const strat = STRATEGIES.find((s) => s.key === strategy)!;
  const years = res ? [...new Set(res.trades.map((t) => t.buyDate.slice(0, 4)))] : [];

  return (
    <div className="min-h-screen bg-slate-950 font-mono text-slate-200">
      <div className="mx-auto w-full max-w-[1500px] space-y-4 px-4 py-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100">BTST Strategies</h1>
            <p className="mt-0.5 text-sm text-slate-400">Buy at the close on a strong-momentum day, sell the next session. Top 50 / 100 / 200 / 250 stocks by traded value, last 10 years.</p>
          </div>
          <nav className="flex gap-4 text-sm">
            <a href="#/strategy" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">← Strategy Tester</a>
            <a href="#/volume" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">Volume Strategy</a>
            <a href="#/etf" className="text-slate-400 underline-offset-2 hover:text-slate-100 hover:underline">ETF Tracker</a>
          </nav>
        </header>

        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <div role="group" aria-label="Strategy" className="inline-flex rounded-full border border-slate-700 p-0.5">
              {STRATEGIES.map((s) => <button key={s.key} type="button" aria-pressed={strategy === s.key} onClick={() => setStrategy(s.key)} className={chip(strategy === s.key)}>{s.name}</button>)}
            </div>
            <div role="group" aria-label="Universe" className="inline-flex rounded-full border border-slate-700 p-0.5">
              {UNIVERSES.map((n) => <button key={n} type="button" aria-pressed={topN === n} onClick={() => setTopN(n)} className={chip(topN === n)}>Top {n}</button>)}
            </div>
            <div role="group" aria-label="Exit" className="inline-flex rounded-full border border-slate-700 p-0.5">
              <button type="button" aria-pressed={mode === 'open'} onClick={() => setMode('open')} className={chip(mode === 'open')}>Sell at next open</button>
              <button type="button" aria-pressed={mode === 'bracket'} onClick={() => setMode('bracket')} className={chip(mode === 'bracket')}>Hold for target / SL</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-400">Buy on</span>
            <div role="group" aria-label="Buy weekdays" className="inline-flex rounded-full border border-slate-700 p-0.5">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((n, i) => {
                const d = i + 1;
                const on = days.includes(d);
                return <button key={n} type="button" aria-pressed={on} onClick={() => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()))} className={chip(on)}>{n}</button>;
              })}
            </div>
            <button type="button" onClick={() => setDays([1, 2, 3, 4])} className="rounded-full border border-slate-700 px-3 py-1 text-slate-300 hover:text-slate-100">Skip Friday</button>
            <button type="button" onClick={() => setDays([1, 2, 3, 4, 5])} className="rounded-full border border-slate-700 px-3 py-1 text-slate-300 hover:text-slate-100">All weekdays</button>
            <span className="text-xs text-slate-500">A Friday buy is sold on Monday, so it carries the weekend.</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" aria-pressed={voOn} onClick={() => setVoOn((v) => !v)} className={`rounded-full border px-3 py-1 transition-colors ${voOn ? 'border-sky-500 bg-sky-500/15 text-sky-300' : 'border-slate-700 text-slate-300 hover:text-slate-100'}`}>
              {voOn ? '✓ ' : ''}Only when Volume Oscillator &gt; +{voLimit}%
            </button>
            <VoLimitPicker />
            <span className="text-xs text-slate-500">VO = (EMA 5 − EMA 10 of volume) ÷ EMA 10, on the buy day.</span>
          </div>
          <p className="text-sm text-slate-400"><b className="text-slate-300">Rule:</b> {strat.rule}{voOn && <> <b className="text-sky-300">Plus:</b> Volume Oscillator above +{voLimit}% on the buy day.</>}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="text-slate-400">Starting pool ₹ <input type="number" min={1000} step={100000} value={capital} onChange={(e) => setCapital(Number(e.target.value))} className={`${num} w-32`} /></label>
            <label className="text-slate-400">Target % <input type="number" min={0.1} step={0.1} value={targetPct} onChange={(e) => setTargetPct(Number(e.target.value))} className={num} /></label>
            <label className="text-slate-400">Stop-loss % <input type="number" min={0.1} step={0.1} value={slPct} onChange={(e) => setSlPct(Number(e.target.value))} className={num} /></label>
            <label className="text-slate-400">Costs + slippage % <input type="number" min={0} step={0.05} value={costPct} onChange={(e) => setCostPct(Number(e.target.value))} className={num} /></label>
            <label className="text-slate-400">Max per trade % <input type="number" min={1} max={100} step={5} value={maxPer} onChange={(e) => setMaxPer(Number(e.target.value))} className={num} /></label>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
            <li>The pool is split equally across the day&apos;s signals, capped at the max per trade; unused cash waits. Gains are reinvested (compounding).</li>
            <li><b className="text-slate-400">Sell at next open</b> is the tested BTST: the target and SL are shown as levels, and a gap past either one simply fills at the open. <b className="text-slate-400">Hold for target / SL</b> keeps the trade through the next session and exits at the target, the stop, or that day&apos;s close (if both are touched the stop is assumed first).</li>
            <li>The “Top N” list is a proxy for Nifty 50/100/200/250: the N most-traded stocks of the Nifty 500, re-ranked daily. It uses today&apos;s Nifty 500 members, so delisted stocks are missing and results lean optimistic.</li>
            <li>Costs: delivery STT 0.1% each side plus stamp and exchange fees is about 0.25%; the default adds 0.10% for slippage at the open. Fills at the exact close and open are assumed. A backtest, not investment advice.</li>
          </ul>
        </section>

        {state.s === 'loading' && <p className="text-sm text-slate-400">Loading…</p>}
        {state.s === 'error' && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{state.message}</p>}

        {res && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
              <Card label={`${rupee(cap)} became`} value={rupee(res.final)} sub={`${pct(res.totalPct, 0)} over ${res.yearsSpan.toFixed(1)} yrs`} cls={tone(res.totalPct)} big />
              <Card label="CAGR" value={pct(res.cagr, 1)} sub={`max drawdown ${pct(res.maxDrawdown, 1)}`} cls={tone(res.cagr)} />
              <Card label="Win rate (price only)" value={`${res.winGross.toFixed(1)}%`} sub={`${res.winNet.toFixed(1)}% after costs`} cls={res.winGross >= 60 ? 'text-emerald-400' : 'text-slate-100'} />
              <Card label="Trades" value={String(res.trades.length)} sub={`${(res.trades.length / Math.max(res.yearsSpan, 1)).toFixed(0)} a year`} cls="text-slate-100" />
              <Card label="Avg per trade" value={pct(res.avgRetPct)} sub={`${rupee(res.avgPnl)} after costs`} cls={tone(res.avgRetPct)} />
              <Card label="Best / worst trade" value={`${pct(res.best, 1)} / ${pct(res.worst, 1)}`} sub="price move" cls="text-slate-100" />
            </section>
            <p className="text-xs text-slate-500">Exits: {Object.entries(res.reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ') || '–'}</p>

            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h2 className="mb-2 text-sm font-semibold text-slate-100">Pool value <span className="font-normal text-slate-500">· starting {rupee(cap)}</span></h2>
              <div className="h-64 w-full">
                <ResponsiveContainer>
                  <LineChart data={res.curve} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v: string) => v.slice(0, 4)} minTickGap={50} />
                    <YAxis scale="log" domain={['auto', 'auto']} tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v: number) => `₹${compact(v)}`} width={70} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', fontSize: 12 }} formatter={(v) => [rupee(Number(v)), 'Pool']} />
                    <Line type="monotone" dataKey="value" stroke="#34d399" dot={false} strokeWidth={1.5} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-xs text-slate-500">Log scale.</p>
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-100">Year by year</h2>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400"><tr>
                    <th className={th}>Year (sold)</th><th className={`${th} text-right`}>Trades</th><th className={`${th} text-right`}>Winners (after costs)</th><th className={`${th} text-right`}>Pool at start</th><th className={`${th} text-right`}>Pool at end</th><th className={`${th} text-right`}>P&amp;L</th><th className={`${th} text-right`}>Year return</th>
                  </tr></thead>
                  <tbody>{res.years.map((y) => (
                    <tr key={y.year} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} font-medium text-slate-100`}>{y.year}</td>
                      <td className={`${td} text-right text-slate-300`}>{y.trades}</td>
                      <td className={`${td} text-right text-slate-300`}>{((y.wins / y.trades) * 100).toFixed(0)}%</td>
                      <td className={`${td} text-right text-slate-300`}>{rupee(y.start)}</td>
                      <td className={`${td} text-right font-medium text-slate-100`}>{rupee(y.end)}</td>
                      <td className={`${td} text-right ${tone(y.pnl)}`}>{rupee(y.pnl)}</td>
                      <td className={`${td} text-right font-medium ${tone(y.pnl)}`}>{pct((y.end / y.start - 1) * 100, 1)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            </section>

            <VoBucketTable
              title={<>Next-day reaction by Volume Oscillator <span className="font-normal text-slate-500">· {q.trim() ? q.trim().toUpperCase() : 'all stocks'}{year !== 'all' ? ` · ${year}` : ''}</span></>}
              items={all.map((t) => ({ vo: t.vo, ret: t.retPct }))}
              retLabel="next-session move"
              note={<>Follows the ledger&apos;s year and symbol filters below, so type a stock in “Search symbol” to see how that stock alone has reacted to volume surges. Move is the price change from the buy close to the exit, before costs.{voOn && ' With the VO filter on, every trade is in the surge row; switch it off to compare.'}</>}
            />

            <section className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-sm font-semibold text-slate-100">Trade ledger <span className="font-normal text-slate-500">· {all.length} trades · newest first</span></h2>
                <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm">
                  <option value="all">All years</option>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
                <input aria-label="Search symbol" placeholder="Search symbol" value={q} onChange={(e) => setQ(e.target.value)} className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm outline-none focus:border-emerald-500" />
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                  <thead className="bg-slate-900 text-left text-xs text-slate-400"><tr>
                    <th className={th}>Bought (close)</th><th className={th}>Stock</th><th className={`${th} text-right`}>Rank</th><th className={`${th} text-right`}>VO</th><th className={`${th} text-right`}>Buy</th>
                    <th className={`${th} text-right`}>Target</th><th className={`${th} text-right`}>SL</th><th className={th}>Sold</th><th className={`${th} text-right`}>Sell</th>
                    <th className={th}>Exit</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Invested</th><th className={`${th} text-right`}>Move</th><th className={`${th} text-right`}>P&amp;L (after costs)</th>
                  </tr></thead>
                  <tbody>{all.slice(0, shown).map((t, i) => (
                    <tr key={`${t.buyDate}-${t.symbol}-${i}`} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} text-slate-300`}>{t.buyDate}</td>
                      <td className={`${td} font-medium text-emerald-300`}>{t.symbol}</td>
                      <td className={`${td} text-right text-slate-500`}>{t.rank}</td>
                      <td className={`${td} text-right`}><VoBadge vo={t.vo} /></td>
                      <td className={`${td} text-right text-slate-200`}>{inr(t.buy)}</td>
                      <td className={`${td} text-right text-emerald-400/80`}>{inr(t.target)}</td>
                      <td className={`${td} text-right text-rose-400/80`}>{inr(t.sl)}</td>
                      <td className={`${td} text-slate-300`}>{t.sellDate}</td>
                      <td className={`${td} text-right text-slate-200`}>{inr(t.sell)}</td>
                      <td className={`${td} ${t.reason.startsWith('Target') ? 'text-emerald-400' : t.reason.startsWith('S') && t.reason !== 'Sold at open' ? 'text-rose-400' : 'text-slate-400'}`}>{t.reason}</td>
                      <td className={`${td} text-right text-slate-400`}>{t.qty}</td>
                      <td className={`${td} text-right text-slate-400`}>{rupee(t.invested)}</td>
                      <td className={`${td} text-right ${tone(t.retPct)}`}>{pct(t.retPct)}</td>
                      <td className={`${td} text-right font-medium ${tone(t.pnl)}`}>{rupee(t.pnl)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
              {shown < all.length && (
                <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded-full border border-slate-700 px-4 py-1.5 text-sm text-slate-300 hover:text-slate-100">Show {Math.min(PAGE, all.length - shown)} more ({all.length - shown} left)</button>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Card({ label, value, sub, cls, big }: { label: string; value: string; sub: string; cls: string; big?: boolean }) {
  return (
    <div className={`rounded-xl border border-slate-800 bg-slate-900/60 p-3 ${big ? 'col-span-2' : ''}`}>
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`mt-1 font-semibold ${big ? 'text-2xl' : 'text-lg'} ${cls}`}>{value}</div>
      <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
    </div>
  );
}
