// A research variant: an EMA cross entry, RSI conditions on three timeframes, optional trend-ending filters and an exit.
import { MARKET, type Exit, type ExitFn, type RuleId, type Sig } from '../etf/strategy/poolEngine';
import type { Ctx } from './indicators';

export interface Variant {
  fast: number;
  slow: number;
  rsiLen: number;
  /** RSI must be above this on that timeframe; null = not checked. */
  rsiD: number | null;
  rsiW: number | null;
  rsiM: number | null;
  /** Daily RSI higher than the day before. */
  rsiUp: boolean;
  filters: FilterId[];
  exit: ExitId;
  target: number;
}

/** The live ★ ETF EMA cross page: EMA 9/26, daily RSI(14) > 50, "+5% target or EMA 9 < EMA 26". */
export const BASE: Variant = { fast: 9, slow: 26, rsiLen: 14, rsiD: 50, rsiW: null, rsiM: null, rsiUp: false, filters: [], exit: 'targetEma', target: 5 };

/** Data the filters can read besides the ETF itself: the NIFTYBEES benchmark. */
export interface Env {
  market: Ctx | null;
}

const mAt = (m: Ctx, date: string) => {
  const r = m.rows;
  let lo = 0;
  let hi = r.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (r[mid].d <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
};
const gt = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && a > b;

export interface FilterDef {
  id: string;
  group: 'Trend' | 'Not stretched' | 'Strength' | 'Volume';
  label: string;
  test: (c: Ctx, i: number, v: Variant, env: Env) => boolean;
}

/** Filters that try to keep out entries taken as the trend is ending. A filter without enough data counts as failed. */
export const FILTERS = [
  { id: 'sma200', group: 'Trend', label: 'Close above its 200-day SMA', test: (c, i) => gt(c.rows[i].c, c.sma(200)[i]) },
  { id: 'sma200up', group: 'Trend', label: '200-day SMA higher than 20 days ago', test: (c, i) => i >= 20 && gt(c.sma(200)[i], c.sma(200)[i - 20]) },
  { id: 'wUp', group: 'Trend', label: 'Weekly EMA fast above weekly EMA slow', test: (c, i, v) => gt(c.ema('W', v.fast).now[i], c.ema('W', v.slow).now[i]) },
  { id: 'wTurn', group: 'Trend', label: 'Weekly EMA fast at or below weekly EMA slow (weekly turn just starting)', test: (c, i, v) => { const a = c.ema('W', v.fast).now[i], b = c.ema('W', v.slow).now[i]; return a != null && b != null && a <= b; } },
  { id: 'mEma10', group: 'Trend', label: 'Monthly close above its monthly EMA 10', test: (c, i) => gt(c.rows[i].c, c.ema('M', 10).now[i]) },
  { id: 'adx', group: 'Trend', label: 'ADX(14) above 20 and higher than 5 days ago', test: (c, i) => i >= 5 && gt(c.adx()[i], 20) && gt(c.adx()[i], c.adx()[i - 5]) },
  { id: 'stD', group: 'Trend', label: 'Daily Supertrend (10, 3) bullish', test: (c, i) => c.st('D').now[i] === 1 },
  { id: 'stW', group: 'Trend', label: 'Weekly Supertrend (10, 3) bullish', test: (c, i) => c.st('W').now[i] === 1 },
  { id: 'macdW', group: 'Trend', label: 'Weekly MACD histogram rising (above last completed week)', test: (c, i) => gt(c.macd('W').now[i], c.macd('W').last[i]) },
  { id: 'atr1', group: 'Not stretched', label: 'Close within 1 ATR(14) above EMA slow', test: (c, i, v) => { const a = c.atr(14)[i], s = emaAt(c, v.slow, i); return a != null && s != null && c.rows[i].c <= s + a; } },
  { id: 'atr2', group: 'Not stretched', label: 'Close within 2 ATR(14) above EMA slow', test: (c, i, v) => { const a = c.atr(14)[i], s = emaAt(c, v.slow, i); return a != null && s != null && c.rows[i].c <= s + 2 * a; } },
  { id: 'atr3', group: 'Not stretched', label: 'Close within 3 ATR(14) above EMA slow', test: (c, i, v) => { const a = c.atr(14)[i], s = emaAt(c, v.slow, i); return a != null && s != null && c.rows[i].c <= s + 3 * a; } },
  { id: 'hi5', group: 'Strength', label: 'Within 5% of the 52-week high', test: (c, i) => { const h = c.high52()[i]; return h != null && c.rows[i].c >= h * 0.95; } },
  { id: 'hi10', group: 'Strength', label: 'Within 10% of the 52-week high', test: (c, i) => { const h = c.high52()[i]; return h != null && c.rows[i].c >= h * 0.9; } },
  { id: 'rs3m', group: 'Strength', label: '3-month return above NIFTYBEES', test: (c, i, _v, e) => { if (!e.market || i < 63) return false; const m = mAt(e.market, c.rows[i].d); if (m < 63) return false; return c.rows[i].c / c.rows[i - 63].c > e.market.rows[m].c / e.market.rows[m - 63].c; } },
  { id: 'regime', group: 'Strength', label: 'NIFTYBEES above its 200-day SMA', test: (c, i, _v, e) => { if (!e.market) return false; const m = mAt(e.market, c.rows[i].d); return m >= 0 && gt(e.market.rows[m].c, e.market.sma(200)[m]); } },
  { id: 'noWhip', group: 'Strength', label: 'No cross down in the last 10 days (no whipsaw)', test: (c, i, v) => { for (let k = Math.max(1, i - 10); k < i; k++) { const f = emaAt(c, v.fast, k), s = emaAt(c, v.slow, k), pf = emaAt(c, v.fast, k - 1), ps = emaAt(c, v.slow, k - 1); if (f != null && s != null && pf != null && ps != null && pf >= ps && f < s) return false; } return true; } },
  { id: 'obv', group: 'Volume', label: 'OBV up over 20 days', test: (c, i) => gt(c.obv20()[i], 0) },
  { id: 'cmf', group: 'Volume', label: 'Chaikin Money Flow (20) above 0', test: (c, i) => gt(c.cmf()[i], 0) },
  { id: 'mfi', group: 'Volume', label: 'Money Flow Index (14) above 50', test: (c, i) => gt(c.mfi()[i], 50) },
  { id: 'vo', group: 'Volume', label: 'Volume Oscillator (5, 10) above 0', test: (c, i) => gt(c.vo()[i], 0) },
  { id: 'relVol', group: 'Volume', label: 'Signal-day volume ≥ 1.5 × its 20-day average', test: (c, i) => { const r = c.relVol()[i]; return r != null && r >= 1.5; } },
] as const satisfies readonly FilterDef[];
export type FilterId = (typeof FILTERS)[number]['id'];
export const filterById = new Map<string, FilterDef>(FILTERS.map((f) => [f.id, f]));

/** Daily EMA through the cache, the same series the entry uses. */
const emaAt = (c: Ctx, n: number, i: number) => c.ema('D', n).now[i];

/** Exits. The five standard ones are the Results tab's (`rulesFor`, without the hindsight-only "skip the never-hit"). */
export interface ExitDef {
  id: string;
  label: (t: number) => string;
  /** False when the exit has no profit target, so the target setting does not change it. */
  usesTarget: boolean;
  /** A standard RuleId, or a custom exit built from the ETF's indicators. */
  rule: RuleId | ((ctxOf: (symbol: string) => Ctx) => ExitFn);
}

const sellAtStop = (j: number, price: number): Exit => ({ j, price, kind: 'stop' });

/**
 * A custom exit. On each bar after the buy: an `intraday` stop (a price the low reaches) counts first, like the −2% stop;
 * then the target (when `useTarget`); then a close-based `check`. `maxDays` sells at that day's close if nothing else did.
 */
function custom(check: (c: Ctx, s: Sig, j: number, peak: { close: number; high: number }) => Exit | null, useTarget: boolean, maxDays?: number, intraday = false) {
  return (ctxOf: (symbol: string) => Ctx): ExitFn =>
    (s, target) => {
      const c = ctxOf(s.symbol);
      const p = s.rows[s.i].c;
      const goal = p * (1 + target / 100);
      const peak = { close: p, high: p };
      const last = maxDays ? Math.min(s.rows.length - 1, s.i + maxDays) : s.rows.length - 1;
      for (let j = s.i + 1; j <= last; j++) {
        const r = s.rows[j];
        const x = check(c, s, j, peak);
        if (x && intraday) return x;
        if (useTarget && r.h >= goal) return { j, price: goal, kind: 'target' };
        if (x) return x;
        peak.close = Math.max(peak.close, r.c);
        peak.high = Math.max(peak.high, r.h);
      }
      if (maxDays && s.i + maxDays < s.rows.length) return { j: s.i + maxDays, price: s.rows[s.i + maxDays].c, kind: 'time' };
      return null;
    };
}

const pctStop = (pct: number) => custom((_c, s, j) => (s.rows[j].l <= s.rows[s.i].c * (1 - pct / 100) ? sellAtStop(j, s.rows[s.i].c * (1 - pct / 100)) : null), true, undefined, true);
const crossDown = (_c: Ctx, s: Sig, j: number): Exit | null => (s.fast[j] != null && s.slow[j] != null && s.fast[j]! < s.slow[j]! ? { j, price: s.rows[j].c, kind: 'ema' } : null);

export const EXITS = [
  { id: 'targetEma', label: (t) => `+${t}% target or EMA fast < EMA slow`, usesTarget: true, rule: 'targetEma' },
  { id: 'hold', label: (t) => `+${t}% target, hold until hit`, usesTarget: true, rule: 'hold' },
  { id: 'time15', label: (t) => `+${t}% target or sell at day 15`, usesTarget: true, rule: 'time15' },
  { id: 'sl2', label: (t) => `+${t}% target or −2% stop-loss`, usesTarget: true, rule: 'sl2' },
  { id: 'ema', label: () => 'Sell when EMA fast < EMA slow (no target)', usesTarget: false, rule: 'ema' },
  { id: 'stop3', label: (t) => `+${t}% target or −3% stop-loss`, usesTarget: true, rule: pctStop(3) },
  { id: 'stop5', label: (t) => `+${t}% target or −5% stop-loss`, usesTarget: true, rule: pctStop(5) },
  { id: 'time30', label: (t) => `+${t}% target or sell at day 30`, usesTarget: true, rule: custom(() => null, true, 30) },
  { id: 'time60', label: (t) => `+${t}% target or sell at day 60`, usesTarget: true, rule: custom(() => null, true, 60) },
  { id: 'emaOr60', label: (t) => `+${t}% target, EMA fast < EMA slow or day 60`, usesTarget: true, rule: custom(crossDown, true, 60) },
  { id: 'atrTrail', label: (t) => `+${t}% target or close 3 ATR below the highest close`, usesTarget: true, rule: custom((c, s, j, pk) => { const a = c.atr(14)[j]; return a != null && s.rows[j].c < pk.close - 3 * a ? { j, price: s.rows[j].c, kind: 'stop' } : null; }, true) },
  { id: 'chandelier', label: () => 'Chandelier: close 3 ATR(22) below the highest high (no target)', usesTarget: false, rule: custom((c, s, j, pk) => { const a = c.atr(22)[j]; return a != null && s.rows[j].c < Math.max(pk.high, s.rows[j].h) - 3 * a ? { j, price: s.rows[j].c, kind: 'stop' } : null; }, false) },
  { id: 'stFlip', label: (t) => `+${t}% target or daily Supertrend turns bearish`, usesTarget: true, rule: custom((c, s, j) => (c.st('D').now[j] === 0 ? { j, price: s.rows[j].c, kind: 'ema' } : null), true) },
] as const satisfies readonly ExitDef[];
export type ExitId = (typeof EXITS)[number]['id'];
export const exitById = new Map<string, ExitDef>(EXITS.map((x) => [x.id, x]));

/** Indices of the variant's signals in one ETF's rows. */
export function signalIdx(c: Ctx, v: Variant, env: Env): number[] {
  const f = c.ema('D', v.fast).now;
  const s = c.ema('D', v.slow).now;
  const rd = c.rsi('D', v.rsiLen).now;
  const rw = v.rsiW != null ? c.rsi('W', v.rsiLen).now : null;
  const rm = v.rsiM != null ? c.rsi('M', v.rsiLen).now : null;
  const tests = v.filters.map((id) => filterById.get(id)!.test);
  const out: number[] = [];
  for (let i = 1; i < c.rows.length; i++) {
    const a = f[i], b = s[i], pa = f[i - 1], pb = s[i - 1];
    if (a == null || b == null || pa == null || pb == null || !(pa <= pb && a > b)) continue;
    if (v.rsiD != null && !gt(rd[i], v.rsiD)) continue;
    if (v.rsiUp && !gt(rd[i], rd[i - 1])) continue;
    if (rw && !gt(rw[i], v.rsiW)) continue;
    if (rm && !gt(rm[i], v.rsiM)) continue;
    if (!tests.every((t) => t(c, i, v, env))) continue;
    out.push(i);
  }
  return out;
}

export const marketOf = (ctxs: Ctx[]): Env => ({ market: ctxs.find((c) => c.symbol === MARKET) ?? null });

/** Short readable name: "EMA 9/26 · RSI 14 D>50 · Weekly turn · +5% target or EMA fast < EMA slow". */
export function describe(v: Variant): { entry: string; rsi: string; filters: string; exit: string } {
  const r = [v.rsiD != null && `D>${v.rsiD}`, v.rsiW != null && `W>${v.rsiW}`, v.rsiM != null && `M>${v.rsiM}`, v.rsiUp && 'rising'].filter(Boolean).join(' ');
  return {
    entry: `EMA ${v.fast}/${v.slow}`,
    rsi: r ? `RSI ${v.rsiLen} ${r}` : 'no RSI',
    filters: v.filters.length ? v.filters.map((id) => filterById.get(id)!.label).join(' + ') : 'none',
    exit: exitById.get(v.exit)!.label(v.target),
  };
}

export const keyOf = (v: Variant) => JSON.stringify([v.fast, v.slow, v.rsiLen, v.rsiD, v.rsiW, v.rsiM, v.rsiUp, [...v.filters].sort(), v.exit, v.target]);
export function encode(v: Variant): string {
  return encodeURIComponent(keyOf(v));
}
export function decode(s: string): Variant | null {
  try {
    const [fast, slow, rsiLen, rsiD, rsiW, rsiM, rsiUp, filters, exit, target] = JSON.parse(decodeURIComponent(s));
    if (!Number.isFinite(fast) || !Number.isFinite(slow) || !exitById.has(exit) || !(filters as string[]).every((f) => filterById.has(f))) return null;
    return { fast, slow, rsiLen, rsiD, rsiW, rsiM, rsiUp: !!rsiUp, filters, exit, target };
  } catch {
    return null;
  }
}
