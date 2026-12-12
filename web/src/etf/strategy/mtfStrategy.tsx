import { inr } from '../format';
import type { GroupStrategy } from './StarredFlip';
import { OBV_DAYS, SMA_DAYS, runMtfVolRsi, type MtfSignal } from './mtfVolRsi';
import { RSI_MIN } from './stRsiFlip';

const signed = (n: number, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;

/** ★ Starred ETFs · Multi-timeframe + volume: the EMA cross filtered by the daily trend, the weekly turn and 20 days of volume. */
export const MTF_STRATEGY: GroupStrategy<MtfSignal> = {
  name: 'Multi-timeframe + volume',
  rule: (
    <>
      daily EMA 9 crosses above EMA 26 with daily RSI (14) above {RSI_MIN}, the close is above its {SMA_DAYS}-day average, the weekly EMA 9 is still at or below the weekly EMA 26 (the weekly trend is only starting to turn up), and OBV rose over the last {OBV_DAYS} trading days (more volume traded on up days than on down days).
    </>
  ),
  note: (
    <>
      Why these filters: on the history of all 32 ★ ETFs (2016–2026), the plain EMA cross signals that fell hardest were the ones taken late in a weekly uptrend, below the {SMA_DAYS}-day average, or after weeks of selling volume. Of the 131 signals that fell 10% or more before reaching +5%, these filters drop 123. Signals that dipped 5% or more before +3% go from about 27% to 13%. The result held separately before 2021 and from 2021 on. A high-volume signal day on its own made little difference: the volume history before it mattered more.
      <br />
      The cost: about a sixth as many signals, so in Results much of the pool waits in cash. With the default exclusions and “+5% target or EMA 9 &lt; EMA 26”, the pool&apos;s worst drawdown is about −6% against −18% for the plain EMA cross, but CAGR is about 8.5% against 16%. With “hold until hit”, a few large trades carry the pool, and its worst drawdown is no better.
    </>
  ),
  run: runMtfVolRsi,
  columns: [
    { head: `vs ${SMA_DAYS}-day`, title: `Close vs its ${SMA_DAYS}-day average`, cell: (s) => `${signed((s.price / s.sma50 - 1) * 100)}%` },
    { head: 'Weekly EMA 9 / 26', title: 'Weekly EMA 9 and EMA 26 on the signal day (the current week counts with the signal-day close)', cell: (s) => `${inr(s.wEma9)} / ${inr(s.wEma26)}` },
    { head: `OBV ${OBV_DAYS}d`, title: `Net OBV change over the last ${OBV_DAYS} days, in days of average volume`, cell: (s) => <span className="text-emerald-400">{signed(s.obv20)}</span> },
  ],
  pool: { engine: runMtfVolRsi, name: 'EMA 9/26 + RSI + weekly + OBV', title: 'Multi-timeframe + volume' },
};
