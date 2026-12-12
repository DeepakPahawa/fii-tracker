import { useMemo, useState } from 'react';
import { inr } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { OBV_DAYS, SMA_DAYS, mtfEngine, type MtfMode, type MtfSignal } from './mtfVolRsi';
import { RSI_MIN } from './stRsiFlip';

const signed = (n: number, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
/** Green when the filter held on the signal day, red when it did not (only possible in "any 2 of 3"). */
const ok = (met: boolean, text: string) => <span className={met ? 'text-emerald-400' : 'text-rose-400'}>{text}</span>;

const MODES: { id: MtfMode; label: string }[] = [
  { id: 'all', label: 'All 3 filters' },
  { id: 'two', label: 'Any 2 of 3' },
];

const FILTERS = `the close is above its ${SMA_DAYS}-day average; the weekly EMA 9 is still at or below the weekly EMA 26 (the weekly trend is only starting to turn up); OBV rose over the last ${OBV_DAYS} trading days (more volume traded on up days than on down days)`;

/** Pool figures with the default exclusions, from the backtest that chose the filters. */
const NOTE: Record<MtfMode, string> = {
  all: 'With all three: of the 131 EMA cross signals that fell 10% or more before reaching +5%, 123 are dropped, and signals that dipped 5% or more before +3% go from about 27% to 13%. The cost is about a sixth as many signals, so in Results much of the pool waits in cash. With “+5% target or EMA 9 < EMA 26”, the worst drawdown is about −6% against −18% for the plain EMA cross, but CAGR is about 8.5% against 16%. With “hold until hit”, a few large trades carry the pool, and its worst drawdown is no better.',
  two: 'With any two: about two thirds of the EMA cross signals pass. Per trade it is only a little safer (56 of the 131 signals that fell 10% or more are dropped; 18% of signals still fall that far, against 20%). The gain shows in the pool: with “+5% target or EMA 9 < EMA 26” and the default exclusions, CAGR is about 16.4% against 16% for the plain EMA cross, and the worst drawdown is about −9% against −18%. With “hold until hit” its worst drawdown is no better.',
};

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
      note: (
        <>
          Why these filters: on the history of all 32 ★ ETFs (2016–2026), the plain EMA cross signals that fell hardest were the ones taken late in a weekly uptrend, below the {SMA_DAYS}-day average, or after weeks of selling volume. The result held separately before 2021 and from 2021 on. A high-volume signal day on its own made little difference: the volume history before it mattered more.
          <br />
          {NOTE[mode]}
        </>
      ),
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
