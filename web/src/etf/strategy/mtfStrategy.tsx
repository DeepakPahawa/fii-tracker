import { useMemo, useState } from 'react';
import { inr } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { OBV_DAYS, SMA_DAYS, mtfEngine, type MtfMode, type MtfSignal } from './mtfVolRsi';
import { RSI_MIN } from './stRsiFlip';
import { VOL_DAYS, VOL_MIN, rulesFor, type RuleId, type SymbolData } from './poolEngine';
import { DEEP_FALL, DEEP_TARGET, DIP_FALL, DIP_TARGET, NOTE_TARGET, SPLIT_DATE, mtfStats, rate, type Tally } from './mtfStats';

const signed = (n: number, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
/** Green when the filter held on the signal day, red when it did not (only possible in "any 2 of 3"). */
const ok = (met: boolean, text: string) => <span className={met ? 'text-emerald-400' : 'text-rose-400'}>{text}</span>;

const MODES: { id: MtfMode; label: string }[] = [
  { id: 'all', label: 'All 3 filters' },
  { id: 'two', label: 'Any 2 of 3' },
];

const FILTERS = `the close is above its ${SMA_DAYS}-day average; the weekly EMA 9 is still at or below the weekly EMA 26 (the weekly trend is only starting to turn up); OBV rose over the last ${OBV_DAYS} trading days (more volume traded on up days than on down days)`;

const pct = (part: number, whole: number) => `${rate(part, whole).toFixed(0)}%`;
const pc1 = (n: number) => `${signed(n)}%`;

/** Why these filters, with every figure worked out from the loaded data (see mtfStats.ts). */
function Note({ data, mode }: { data: SymbolData[]; mode: MtfMode }) {
  const st = useMemo(() => mtfStats(data, mode), [data, mode]);
  const { plain: p, filtered: f, byFilter: b, halves: h, pool } = st;
  const deep = (t: Tally) => pct(t.deep, t.n);
  const rules = rulesFor(NOTE_TARGET);
  const label = (id: RuleId) => rules.find((r) => r.id === id)!.label;
  const split = SPLIT_DATE.slice(0, 4);
  return (
    <>
      Why these filters, on {st.etfs} ★ ETFs ({st.from.slice(0, 4)}–{st.to.slice(0, 4)}): {deep(p)} of the {p.n} plain EMA cross signals fell {DEEP_FALL}% or more before reaching +{DEEP_TARGET}%. That share is {deep(b.weeklyTurn.failed)} when the weekly EMA 9 was already above the weekly EMA 26 against {deep(b.weeklyTurn.held)} when it was not; {deep(b.above50.failed)} below the {SMA_DAYS}-day average against {deep(b.above50.held)} above it; {deep(b.obv.failed)} when OBV fell over {OBV_DAYS} days against {deep(b.obv.held)} when it rose. A high-volume signal day ({VOL_MIN}× its {VOL_DAYS}-day average or more) on its own: {deep(st.highVolDay)} of {st.highVolDay.n} signals.
      <br />
      With {mode === 'all' ? 'all three' : 'any two'}: {f.n} of {p.n} signals pass ({pct(f.n, p.n)}). Of the {p.deep} that fell {DEEP_FALL}% or more before +{DEEP_TARGET}%, {p.deep - f.deep} are dropped ({h.before.dropped} of {h.before.deep} before {split}, {h.after.dropped} of {h.after.deep} from {split} on), and {deep(f)} of the signals that pass still fall that far, against {deep(p)}. Signals that dipped {DIP_FALL}% or more before +{DIP_TARGET}%: {pct(f.dip, f.n)} against {pct(p.dip, p.n)}.
      <br />
      In Results, with the default exclusions and a +{NOTE_TARGET}% target: with “{label('targetEma')}”, CAGR {pc1(pool.filtered.targetEma.cagr)} against {pc1(pool.plain.targetEma.cagr)} for the plain EMA cross and worst drawdown {pc1(pool.filtered.targetEma.maxDrawdown)} against {pc1(pool.plain.targetEma.maxDrawdown)}. With “{label('hold')}”, CAGR {pc1(pool.filtered.hold.cagr)} against {pc1(pool.plain.hold.cagr)} and worst drawdown {pc1(pool.filtered.hold.maxDrawdown)} against {pc1(pool.plain.hold.maxDrawdown)}.
    </>
  );
}

/** ★ Starred ETFs · Multi-timeframe + volume: the EMA cross filtered by the daily trend, the weekly turn and 20 days of volume. */
export default function StarredMtf() {
  const [mode, setMode] = useState<MtfMode>('all');
  const strategy = useMemo<GroupStrategy<MtfSignal>>(
    () => ({
      name: 'Multi-timeframe + volume',
      rule: (
        <>
          daily EMA 9 crosses above EMA 26 with daily RSI (14) above {RSI_MIN}, and {mode === 'all' ? 'all three' : 'at least two'} of these hold: {FILTERS}.
        </>
      ),
      controls: (
        <div role="group" aria-label="Filters required" className="inline-flex rounded-full border border-slate-700 p-0.5">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${mode === m.id ? 'chip-on' : 'text-slate-400 hover:text-slate-100'}`}>
              {m.label}
            </button>
          ))}
        </div>
      ),
      note: (data) => <Note data={data} mode={mode} />,
      run: mtfEngine[mode],
      columns: [
        { head: `vs ${SMA_DAYS}-day`, title: `Close vs its ${SMA_DAYS}-day average`, cell: (s) => (s.sma50 != null ? ok(s.met.above50, `${signed((s.price / s.sma50 - 1) * 100)}%`) : '–') },
        { head: 'Weekly EMA 9 / 26', title: 'Weekly EMA 9 and EMA 26 on the signal day (the current week counts with the signal-day close)', cell: (s) => (s.wEma9 != null && s.wEma26 != null ? ok(s.met.weeklyTurn, `${inr(s.wEma9)} / ${inr(s.wEma26)}`) : '–') },
        { head: `OBV ${OBV_DAYS}d`, title: `Net OBV change over the last ${OBV_DAYS} days, in days of average volume`, cell: (s) => (s.obv20 != null ? ok(s.met.obv, signed(s.obv20)) : '–') },
      ],
      pool: { engine: mtfEngine[mode], name: mode === 'all' ? 'EMA 9/26 + RSI + all 3 filters' : 'EMA 9/26 + RSI + 2 of 3 filters', title: 'Multi-timeframe + volume' },
    }),
    [mode],
  );
  return <StarredFlip strategy={strategy} />;
}
