import { useEffect, useMemo, useState } from 'react';
import { loadHistory, type HRow } from '../analysis/history';
import { inr, pct } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { DEFAULT_EXCLUDED } from './poolEngine';
import { SPLIT_DATE } from './mtfStats';
import { RSI_MIN } from './stRsiFlip';
import { MARKET, PAIR, TREND_DAYS, regimeEngine, type RegimeSignal } from './regimeCross';
import { Ctx } from '../../research/indicators';
import { score, type Score } from '../../research/score';
import { BASE, marketOf, type Variant } from '../../research/variant';

/** This page's rule as a research variant, so its figures come from the same scoring as the Signal research pages. */
const VARIANT: Variant = { ...BASE, fast: PAIR.fast, slow: PAIR.slow, filters: ['regime'], exit: 'targetEma', target: 5 };

const p1 = (n: number | null) => (n == null ? '–' : pct(n, 1));

/** This page against the live EMA 9/26 page, on the ETFs the Results tab trades by default and on all ★ ETFs. */
function Note({ data }: { data: { symbol: string; rows: HRow[] }[] }) {
  const rows = useMemo(() => {
    const ctxs = data.map((d) => new Ctx(d.symbol, d.rows));
    const env = marketOf(ctxs);
    const sets: [string, Ctx[]][] = [
      [`without the ${DEFAULT_EXCLUDED.length} excluded`, ctxs.filter((c) => !DEFAULT_EXCLUDED.includes(c.symbol))],
      [`all ${ctxs.length} ★ ETFs`, ctxs],
    ];
    return sets.map(([name, cs]) => ({ name, page: score(cs, VARIANT, env), live: score(cs, BASE, env) }));
  }, [data]);
  const split = SPLIT_DATE.slice(0, 4);
  const line = (s: Score) => `${s.all.signals} signals, CAGR ${p1(s.all.cagr)}, worst drawdown ${p1(s.maxDrawdown)}, CAGR ${p1(s.before.cagr)} before ${split} and ${p1(s.after.cagr)} from ${split}, ${s.all.fellHard?.toFixed(0)}% of signals fell 10% or more before +5%`;
  return (
    <>
      Chosen on the Signal research pages after about 900 variants were tested, so part of its edge may be luck; the {split}-on figures are the fairer check. Pool at +5% with “+5% target or EMA {PAIR.fast} &lt; EMA {PAIR.slow}”, ₹10 lakh, no costs:
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {rows.map((r) => (
          <li key={r.name}>
            {r.name}: this page {line(r.page)}; the EMA 9/26 page {line(r.live)}.
          </li>
        ))}
      </ul>
    </>
  );
}

/** ★ Starred ETFs · EMA 8/21 + market filter. */
export default function StarredRegime() {
  const [market, setMarket] = useState<HRow[] | null | undefined>(undefined);
  useEffect(() => {
    loadHistory(MARKET).then(setMarket, () => setMarket(null));
  }, []);
  const strategy = useMemo<GroupStrategy<RegimeSignal> | null>(() => {
    if (!market) return null;
    const run = regimeEngine(market);
    return {
      name: `EMA ${PAIR.fast}/${PAIR.slow} + market filter`,
      rule: (
        <>
          daily EMA {PAIR.fast} crosses above EMA {PAIR.slow} with daily RSI (14) above {RSI_MIN}, taken only while {MARKET} closes above its {TREND_DAYS}-day average. Results opens on “+5% target or EMA {PAIR.fast} &lt; EMA {PAIR.slow}”.
        </>
      ),
      note: (data) => <Note data={data} />,
      run,
      columns: [
        { head: `EMA ${PAIR.fast} / ${PAIR.slow}`, title: 'Daily EMA fast and slow on the signal day', cell: (s) => `${inr(s.ema9)} / ${inr(s.ema26)}` },
        { head: `${MARKET} vs ${TREND_DAYS}-day`, title: `${MARKET} close against its ${TREND_DAYS}-day average on the signal day`, cell: (s) => <span className="text-emerald-400">{pct((s.mClose / s.mSma - 1) * 100, 1)}</span> },
      ],
      pool: { engine: run, name: `EMA ${PAIR.fast}/${PAIR.slow} + RSI + market filter`, title: `EMA ${PAIR.fast}/${PAIR.slow} + market filter`, pair: PAIR, target: 5, rule: 'targetEma' },
    };
  }, [market]);
  if (market === undefined) return <p className="text-sm text-slate-400">Loading {MARKET}…</p>;
  if (!strategy) return <p role="alert" className="text-sm text-rose-300">No history for {MARKET}, which the market filter needs.</p>;
  return <StarredFlip strategy={strategy} />;
}
