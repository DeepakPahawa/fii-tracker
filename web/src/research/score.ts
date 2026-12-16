// Scores one research variant on the loaded ★ ETFs: per-signal results under its exit, and the ₹10 lakh pool through
// the shared simulator. Every metric is also split before and from SPLIT_DATE, so a variant that only fits the early
// years shows up. All figures come from the data; nothing is typed in.
import { exitFor, simulate, type RuleId, type ExitFn, type Sig } from '../etf/strategy/poolEngine';
import { DEEP_FALL, DEEP_TARGET, SPLIT_DATE, fallBefore } from '../etf/strategy/mtfStats';
import type { Ctx } from './indicators';
import { exitById, keyOf, signalIdx, type Env, type Variant } from './variant';

export const CAPITAL = 1_000_000;
/** A trade held longer than this many trading days counts as money locked. */
export const LOCK_DAYS = 60;
/** Trading days in a month, to state return per month of money locked. */
export const MONTH_DAYS = 21;
const YEAR_MS = 365.25 * 864e5;

/** Figures for one period (all data, before SPLIT_DATE or from it). */
export interface Part {
  signals: number;
  /** % of signals that fell DEEP_FALL% or more before +DEEP_TARGET%. */
  fellHard: number | null;
  /** Sum of trade returns ÷ sum of trading days held × MONTH_DAYS: % earned per month the money is in a trade. */
  perMonth: number | null;
  cagr: number | null;
}

export interface Score {
  key: string;
  /** Same for two variants that take exactly the same trades under the same exit, so duplicates can be folded. */
  same: string;
  v: Variant;
  all: Part;
  before: Part;
  after: Part;
  perYear: number;
  /** % of signals whose daily high reached +5% / +3% before the data ends. */
  hit5: number | null;
  hit3: number | null;
  /** Median trading days to +5% over signals that got there. */
  med5: number | null;
  /** % of trades held more than LOCK_DAYS, or still open after that long. */
  locked: number | null;
  avgDays: number | null;
  /** Trades with no exit yet (valued at the last close for return per month). */
  open: number;
  maxDrawdown: number;
  calmar: number | null;
  final: number;
  years: { year: number; signals: number; end: number; growth: number }[];
}

const median = (a: number[]) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);

export function ruleOf(v: Variant, ctxOf: (symbol: string) => Ctx): RuleId | ExitFn {
  const r = exitById.get(v.exit)!.rule;
  return typeof r === 'function' ? r(ctxOf) : r;
}

/** The variant's signals as the pool simulator's `Sig`, oldest first. The pool filters (regime, trend…) are not used here. */
export function sigsOf(ctxs: Ctx[], v: Variant, env: Env): Sig[] {
  const out: Sig[] = [];
  for (const c of ctxs) {
    const fast = c.ema('D', v.fast).now;
    const slow = c.ema('D', v.slow).now;
    for (const i of signalIdx(c, v, env)) out.push({ symbol: c.symbol, date: c.rows[i].d, rows: c.rows, i, fast, slow, regimeOk: null, marketShortOk: null, underlyingOk: null, trendOk: null, adx: null, relVol: null });
  }
  return out.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : a.date.localeCompare(b.date)));
}

/** `ctxs`: the ETFs traded. `env.market` may be an ETF that is not traded. */
export function score(ctxs: Ctx[], v: Variant, env: Env): Score {
  const bySym = new Map(ctxs.map((c) => [c.symbol, c]));
  const rule = ruleOf(v, (s) => bySym.get(s)!);
  const sigs = sigsOf(ctxs, v, env);

  const acc = () => ({ n: 0, deep: 0, ret: 0, days: 0 });
  const parts = { all: acc(), before: acc(), after: acc() };
  let hit5 = 0, hit3 = 0, locked = 0, open = 0;
  const d5: number[] = [];
  const held: number[] = [];
  for (const s of sigs) {
    const { rows, i } = s;
    const p = rows[i].c;
    let r5: number | null = null;
    let r3 = false;
    for (let j = i + 1; j < rows.length; j++) {
      if (!r3 && rows[j].h >= p * 1.03) r3 = true;
      if (rows[j].h >= p * 1.05) { r5 = j - i; r3 = true; break; }
    }
    if (r5 != null) { hit5++; d5.push(r5); }
    if (r3) hit3++;
    const x = exitFor(rule, s, v.target);
    const last = rows.length - 1;
    const days = Math.max(1, x ? x.j - i : last - i);
    const ret = ((x ? x.price : rows[last].c) / p - 1) * 100;
    if (!x) open++;
    if (days > LOCK_DAYS) locked++;
    held.push(days);
    const deep = fallBefore(rows, i, DEEP_TARGET) >= DEEP_FALL;
    for (const k of ['all', s.date < SPLIT_DATE ? 'before' : 'after'] as const) {
      const a = parts[k];
      a.n++;
      if (deep) a.deep++;
      a.ret += ret;
      a.days += days;
    }
  }

  const sim = simulate(sigs, rule, CAPITAL, v.target);
  const lastData = ctxs.reduce((m, c) => (c.rows.length && c.rows[c.rows.length - 1].d > m ? c.rows[c.rows.length - 1].d : m), '');
  const firstData = ctxs.reduce((m, c) => (c.rows.length && (!m || c.rows[0].d < m) ? c.rows[0].d : m), '');
  const start = sim.trades.find((t) => t.outcome !== 'skipped')?.date ?? '';
  const splitYear = Number(SPLIT_DATE.slice(0, 4)) - 1;
  const atSplit = sim.years.find((y) => y.year === splitYear)?.end ?? null;
  const yrs = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / YEAR_MS;
  const cagr = (from: number, to: number, y: number) => (y > 0.25 && from > 0 ? ((to / from) ** (1 / y) - 1) * 100 : null);
  const cagrBefore = start && start < SPLIT_DATE && atSplit != null ? cagr(CAPITAL, atSplit, yrs(start, SPLIT_DATE)) : null;
  const cagrAfter = atSplit != null ? cagr(atSplit, sim.final, yrs(start > SPLIT_DATE ? start : SPLIT_DATE, lastData)) : start ? cagr(CAPITAL, sim.final, yrs(start, lastData)) : null;

  const part = (a: ReturnType<typeof acc>, c: number | null): Part => ({ signals: a.n, fellHard: share(a.deep, a.n), perMonth: a.days ? (a.ret / a.days) * MONTH_DAYS : null, cagr: c });
  const span = firstData && lastData ? yrs(firstData, lastData) : 0;
  let h = 0;
  for (const t of `${v.exit}|${v.target}|${sigs.map((q) => q.symbol + q.date).join(',')}`) h = (Math.imul(h, 31) + t.charCodeAt(0)) | 0;
  return {
    key: keyOf(v),
    same: `${sigs.length}:${h}`,
    v,
    all: part(parts.all, sim.taken ? sim.cagr : null),
    before: part(parts.before, cagrBefore),
    after: part(parts.after, cagrAfter),
    perYear: span > 0 ? sigs.length / span : 0,
    hit5: share(hit5, sigs.length),
    hit3: share(hit3, sigs.length),
    med5: median(d5),
    locked: share(locked, sigs.length),
    avgDays: held.length ? held.reduce((a, b) => a + b, 0) / held.length : null,
    open,
    maxDrawdown: sim.maxDrawdown,
    calmar: sim.taken && sim.maxDrawdown < 0 ? sim.cagr / -sim.maxDrawdown : null,
    final: sim.final,
    years: sim.years.map((y) => ({ year: y.year, signals: y.signals, end: y.end, growth: y.growth })),
  };
}
