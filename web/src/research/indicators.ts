// Indicator series for the signal research pages, on daily, weekly or monthly bars, cached per ETF.
// Weekly and monthly values on a day use the completed weeks / months plus the current one closing at that day's close,
// so nothing from later in the week or month leaks in. Every value is worked out from the loaded data.
import type { HRow } from '../etf/analysis/history';
import { adx, relVolume, sma } from '../etf/strategy/poolEngine';
import { obvChange } from '../etf/strategy/mtfVolRsi';

export type Tf = 'D' | 'W' | 'M';
export const TF_NAME: Record<Tf, string> = { D: 'daily', W: 'weekly', M: 'monthly' };

interface Bar {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** An indicator that takes one bar at a time. `next` never changes `s`, so a tentative bar can be tried and dropped. */
interface Stepper<S> {
  init(): S;
  next(s: S, b: Bar): S;
  value(s: S): number | null;
}

/** EMA seeded with the SMA of the first `n` closes (TradingView's ta.ema), like `ema` in stRsiFlip.ts. */
const emaStep = (n: number, pick: (b: Bar) => number = (b) => b.c): Stepper<{ k: number; sum: number; e: number | null }> => ({
  init: () => ({ k: 0, sum: 0, e: null }),
  next: (s, b) => {
    const x = pick(b);
    if (s.e != null) return { k: s.k + 1, sum: 0, e: x * (2 / (n + 1)) + s.e * (1 - 2 / (n + 1)) };
    const sum = s.sum + x;
    return s.k + 1 === n ? { k: n, sum: 0, e: sum / n } : { k: s.k + 1, sum, e: null };
  },
  value: (s) => s.e,
});

/** RSI with Wilder's smoothing, like `rsiSeries` in momentum.ts. */
const rsiStep = (n: number): Stepper<{ prev: number | null; k: number; g: number; l: number }> => ({
  init: () => ({ prev: null, k: 0, g: 0, l: 0 }),
  next: (s, b) => {
    if (s.prev == null) return { prev: b.c, k: 0, g: 0, l: 0 };
    const ch = b.c - s.prev;
    const g = Math.max(ch, 0);
    const l = Math.max(-ch, 0);
    const k = s.k + 1;
    if (k < n) return { prev: b.c, k, g: s.g + g, l: s.l + l };
    if (k === n) return { prev: b.c, k, g: (s.g + g) / n, l: (s.l + l) / n };
    return { prev: b.c, k, g: (s.g * (n - 1) + g) / n, l: (s.l * (n - 1) + l) / n };
  },
  value: (s) => (s.k < n ? null : s.l === 0 ? (s.g === 0 ? 50 : 100) : 100 - 100 / (1 + s.g / s.l)),
});

/** MACD (12, 26) histogram against its 9-bar signal line. */
function macdStep(): Stepper<{ f: ReturnType<ReturnType<typeof emaStep>['init']>; s: ReturnType<ReturnType<typeof emaStep>['init']>; sig: ReturnType<ReturnType<typeof emaStep>['init']>; h: number | null }> {
  const f = emaStep(12);
  const sl = emaStep(26);
  const sig = emaStep(9);
  return {
    init: () => ({ f: f.init(), s: sl.init(), sig: sig.init(), h: null }),
    next: (st, b) => {
      const nf = f.next(st.f, b);
      const ns = sl.next(st.s, b);
      const a = f.value(nf);
      const c = sl.value(ns);
      if (a == null || c == null) return { f: nf, s: ns, sig: st.sig, h: null };
      const m = a - c;
      const nsig = sig.next(st.sig, { o: m, h: m, l: m, c: m, v: 0 });
      const sv = sig.value(nsig);
      return { f: nf, s: ns, sig: nsig, h: sv == null ? null : m - sv };
    },
    value: (st) => st.h,
  };
}

/** Supertrend (ATR 10, × 3), like `supertrend` in momentum.ts: 1 while bullish, 0 while bearish. */
function stStep(period = 10, mult = 3): Stepper<{ i: number; pc: number; atr: number; fu: number; fl: number; bull: boolean; prevSt: number }> {
  return {
    init: () => ({ i: -1, pc: NaN, atr: 0, fu: 0, fl: 0, bull: true, prevSt: 0 }),
    next: (s, r) => {
      const i = s.i + 1;
      if (i === 0) return { ...s, i, pc: r.c };
      const tr = Math.max(r.h - r.l, Math.abs(r.h - s.pc), Math.abs(r.l - s.pc));
      if (i < period) return { ...s, i, pc: r.c, atr: s.atr + tr };
      const atr = i === period ? (s.atr + tr) / period : (s.atr * (period - 1) + tr) / period;
      const hl2 = (r.h + r.l) / 2;
      const up = hl2 + mult * atr;
      const lo = hl2 - mult * atr;
      let { fu, fl, bull } = s;
      if (i === period) {
        fu = up;
        fl = lo;
        bull = r.c > hl2;
      } else {
        const nfu = up < fu || s.pc > fu ? up : fu;
        const nfl = lo > fl || s.pc < fl ? lo : fl;
        bull = s.prevSt === fu ? r.c > nfu : r.c >= nfl;
        fu = nfu;
        fl = nfl;
      }
      return { i, pc: r.c, atr, fu, fl, bull, prevSt: bull ? fl : fu };
    },
    value: (s) => (s.i >= period ? (s.bull ? 1 : 0) : null),
  };
}

/** Monday of the week a date falls in. */
const weekOf = (d: string) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  const wd = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - wd * 864e5).toISOString().slice(0, 10);
};

const barOf = (r: HRow): Bar => ({ o: Number.isFinite(r.o) ? r.o : r.c, h: Number.isFinite(r.h) ? r.h : r.c, l: Number.isFinite(r.l) ? r.l : r.c, c: r.c, v: r.v > 0 ? r.v : 0 });

/** `now[i]`: the value on day i (the current week / month closing at day i's close). `last[i]`: at the last completed bar before it. */
export interface Htf {
  now: (number | null)[];
  last: (number | null)[];
}

function run<S>(rows: HRow[], tf: Tf, st: Stepper<S>): Htf {
  const now: (number | null)[] = new Array(rows.length).fill(null);
  const last: (number | null)[] = new Array(rows.length).fill(null);
  let done = st.init();
  if (tf === 'D') {
    for (let i = 0; i < rows.length; i++) {
      last[i] = st.value(done);
      done = st.next(done, barOf(rows[i]));
      now[i] = st.value(done);
    }
    return { now, last };
  }
  let key = '';
  let cur: Bar | null = null;
  for (let i = 0; i < rows.length; i++) {
    const k = tf === 'W' ? weekOf(rows[i].d) : rows[i].d.slice(0, 7);
    const b = barOf(rows[i]);
    if (k !== key) {
      if (cur) done = st.next(done, cur);
      key = k;
      cur = b;
    } else cur = { o: cur!.o, h: Math.max(cur!.h, b.h), l: Math.min(cur!.l, b.l), c: b.c, v: cur!.v + b.v };
    last[i] = st.value(done);
    now[i] = st.value(st.next(done, cur));
  }
  return { now, last };
}

/** Wilder's ATR on daily bars. */
function atr(rows: HRow[], n: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  let a = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const pc = rows[i - 1].c;
    const tr = Math.max(r.h - r.l, Math.abs(r.h - pc), Math.abs(r.l - pc));
    if (i < n) a += tr;
    else {
      a = i === n ? (a + tr) / n : (a * (n - 1) + tr) / n;
      out[i] = a;
    }
  }
  return out;
}

/** Chaikin Money Flow over `n` days: volume-weighted close location in the day's range. Null without volume. */
function cmf(rows: HRow[], n: number): (number | null)[] {
  return rows.map((_, i) => {
    if (i < n - 1) return null;
    let mfv = 0;
    let vol = 0;
    for (let k = i - n + 1; k <= i; k++) {
      const r = rows[k];
      const v = r.v > 0 ? r.v : 0;
      const range = r.h - r.l;
      mfv += range > 0 ? (((r.c - r.l) - (r.h - r.c)) / range) * v : 0;
      vol += v;
    }
    return vol > 0 ? mfv / vol : null;
  });
}

/** Money Flow Index over `n` days (a volume-weighted RSI of the typical price). Null without volume. */
function mfi(rows: HRow[], n: number): (number | null)[] {
  const tp = rows.map((r) => (r.h + r.l + r.c) / 3);
  return rows.map((_, i) => {
    if (i < n) return null;
    let pos = 0;
    let neg = 0;
    for (let k = i - n + 1; k <= i; k++) {
      const f = tp[k] * (rows[k].v > 0 ? rows[k].v : 0);
      if (tp[k] > tp[k - 1]) pos += f;
      else if (tp[k] < tp[k - 1]) neg += f;
    }
    if (pos + neg === 0) return null;
    return neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  });
}

/** Volume Oscillator: (EMA 5 of volume − EMA 10 of volume) ÷ EMA 10, in %. Research pages only (see the root CLAUDE.md). */
function volOsc(rows: HRow[], fast = 5, slow = 10): (number | null)[] {
  const f = run(rows, 'D', emaStep(fast, (b) => b.v)).now;
  const s = run(rows, 'D', emaStep(slow, (b) => b.v)).now;
  return rows.map((_, i) => (f[i] != null && s[i] != null && s[i]! > 0 ? ((f[i]! - s[i]!) / s[i]!) * 100 : null));
}

/** Highest daily high over the last `n` days (52 weeks ≈ 250), including today. */
function highest(rows: HRow[], n: number): (number | null)[] {
  return rows.map((_, i) => {
    if (i < n - 1) return null;
    let h = -Infinity;
    for (let k = i - n + 1; k <= i; k++) h = Math.max(h, rows[k].h);
    return h;
  });
}

/** One ETF's rows with every indicator worked out once on first use. */
export class Ctx {
  readonly at: Map<string, number>;
  private cache = new Map<string, unknown>();
  constructor(readonly symbol: string, readonly rows: HRow[]) {
    this.at = new Map(rows.map((r, i) => [r.d, i]));
  }
  private memo<T>(key: string, make: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, make());
    return this.cache.get(key) as T;
  }
  ema = (tf: Tf, n: number) => this.memo(`ema:${tf}:${n}`, () => run(this.rows, tf, emaStep(n)));
  rsi = (tf: Tf, n: number) => this.memo(`rsi:${tf}:${n}`, () => run(this.rows, tf, rsiStep(n)));
  macd = (tf: Tf) => this.memo(`macd:${tf}`, () => run(this.rows, tf, macdStep()));
  st = (tf: Tf) => this.memo(`st:${tf}`, () => run(this.rows, tf, stStep()));
  sma = (n: number) => this.memo(`sma:${n}`, () => sma(this.rows, n));
  atr = (n: number) => this.memo(`atr:${n}`, () => atr(this.rows, n));
  adx = () => this.memo('adx', () => adx(this.rows, 14));
  obv20 = () => this.memo('obv20', () => this.rows.map((_, i) => obvChange(this.rows, i)));
  cmf = () => this.memo('cmf', () => cmf(this.rows, 20));
  mfi = () => this.memo('mfi', () => mfi(this.rows, 14));
  vo = () => this.memo('vo', () => volOsc(this.rows));
  relVol = () => this.memo('relVol', () => this.rows.map((_, i) => relVolume(this.rows, i)));
  high52 = () => this.memo('high52', () => highest(this.rows, 250));
}
