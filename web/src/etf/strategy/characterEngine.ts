// One ETF's character: how each calendar month behaves across its history, and dip-buy strategies with no stop-loss
// (buy a fixed ₹ amount after a fall, sell only at a profit target), run on a fixed pool.
// Every figure here is computed from the loaded rows; only the inputs below are constants.

import type { HRow } from '../analysis/history';
import { mean, median, stdev } from '../analysis/history';

/** Total fund. */
export const CAPITAL = 1_000_000;
/** Slot sizing: the fund is split into this many equal slots; a buy takes one free slot's money and its sale (profit
 * included) goes back to that slot. */
export const SLOTS = 20;
/** Each slot's starting money. */
export const PER_TRADE = CAPITAL / SLOTS;
/** Monthly income goal as a % of the starting fund. */
export const MONTHLY_GOAL_PCT = 3;
/** Fall sizes tested (%), largest first. */
export const FALLS = [5, 4, 3, 2, 1.5, 1, 0.5] as const;
/** Profit targets tested (%), highest first. */
export const DIP_TARGETS = [3, 2.5, 2] as const;
/** "Fall from the high" looks back this many trading days for the highest close. */
export const HIGH_LOOKBACK = 20;

/** Month classification inputs. */
export const RISING_UP_RATE = 70; // % of years up, or more
export const FALLING_UP_RATE = 30; // % of years up, or fewer
/** Range bound: average size of the month's move at or below this share of the ETF's average month (and not Rising / Falling). */
export const RANGE_REL = 0.75;
/** Fewer years than this and a month is not classified. */
export const MIN_YEARS = 3;

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type MonthClass = 'Rising' | 'Falling' | 'Range bound' | 'Mixed' | 'Too few years';

export interface MonthBar {
  /** yyyy-mm */
  key: string;
  year: number;
  /** 0–11 */
  month: number;
  /** Close-to-close return of the month, %. */
  ret: number;
  /** (highest close − lowest close) / previous month close, %. Closes, not highs and lows, so stray ticks don't widen it. */
  range: number;
  /** Days in the month whose close fell `dipFall`% or more from the day before. */
  dipDays: number;
}

export interface MonthStat {
  month: number;
  years: number;
  up: number;
  upRate: number;
  avg: number;
  median: number;
  avgAbs: number;
  avgRange: number;
  best: number;
  worst: number;
  dipDaysPerYear: number;
  cls: MonthClass;
}

export interface SeasonWindow {
  /** First month of the 3-month window, 0–11. */
  start: number;
  label: string;
  years: number;
  up: number;
  upRate: number;
  avg: number;
}

export interface Character {
  from: string;
  to: string;
  years: number;
  cagr: number;
  vol: number;
  maxDd: number;
  maxDdPeak: string;
  maxDdTrough: string;
  /** Trading days from the trough back to the old peak, null if not recovered yet. */
  recoveryDays: number | null;
  bars: MonthBar[];
  months: MonthStat[];
  windows: SeasonWindow[];
  overallAvgAbs: number;
  dipFall: number;
}

/** Rows with usable prices. */
export const clean = (rows: HRow[]) => rows.filter((r) => r.c > 0 && Number.isFinite(r.c) && Number.isFinite(r.h) && Number.isFinite(r.l) && r.h > 0 && r.l > 0);

/** True when the data covers the month to (about) its end: the next weekday after the last row is in the next month. */
function monthComplete(lastDate: string): boolean {
  const d = new Date(`${lastDate}T00:00:00Z`);
  const n = new Date(d);
  do n.setUTCDate(n.getUTCDate() + 1);
  while (n.getUTCDay() === 0 || n.getUTCDay() === 6);
  return n.getUTCMonth() !== d.getUTCMonth();
}

/** One bar per finished calendar month: close-to-close return against the month before (the current month is left out until it ends). */
export function monthBars(raw: HRow[], dipFall = 3): MonthBar[] {
  const rows = clean(raw);
  const groups = new Map<string, HRow[]>();
  for (const r of rows) {
    const k = r.d.slice(0, 7);
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const keys = [...groups.keys()];
  const bars: MonthBar[] = [];
  let prevClose: number | null = null;
  let prevDay: number | null = null;
  keys.forEach((k, i) => {
    const g = groups.get(k)!;
    const close = g[g.length - 1].c;
    let dipDays = 0;
    for (const r of g) {
      if (prevDay !== null && (r.c / prevDay - 1) * 100 <= -dipFall) dipDays++;
      prevDay = r.c;
    }
    const complete = i < keys.length - 1 || monthComplete(g[g.length - 1].d);
    if (prevClose !== null && complete) {
      const hi = Math.max(...g.map((r) => r.c));
      const lo = Math.min(...g.map((r) => r.c));
      bars.push({ key: k, year: Number(k.slice(0, 4)), month: Number(k.slice(5, 7)) - 1, ret: (close / prevClose - 1) * 100, range: ((hi - lo) / prevClose) * 100, dipDays });
    }
    prevClose = close;
  });

  return bars;
}

export function character(raw: HRow[], dipFall = 3): Character {
  const rows = clean(raw);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const years = (last.t - first.t) / (365.25 * 864e5);

  const bars = monthBars(rows, dipFall);

  const overallAvgAbs = bars.length ? mean(bars.map((b) => Math.abs(b.ret))) : 0;

  const months: MonthStat[] = MONTH_NAMES.map((_, m) => {
    const b = bars.filter((x) => x.month === m);
    const rets = b.map((x) => x.ret);
    const up = rets.filter((x) => x > 0).length;
    const upRate = b.length ? (up / b.length) * 100 : 0;
    const avg = b.length ? mean(rets) : 0;
    const avgAbs = b.length ? mean(rets.map(Math.abs)) : 0;
    let cls: MonthClass;
    if (b.length < MIN_YEARS) cls = 'Too few years';
    else if (upRate >= RISING_UP_RATE && avg > 0) cls = 'Rising';
    else if (upRate <= FALLING_UP_RATE && avg < 0) cls = 'Falling';
    else if (avgAbs <= RANGE_REL * overallAvgAbs) cls = 'Range bound';
    else cls = 'Mixed';
    return {
      month: m,
      years: b.length,
      up,
      upRate,
      avg,
      median: b.length ? median(rets) : 0,
      avgAbs,
      avgRange: b.length ? mean(b.map((x) => x.range)) : 0,
      best: b.length ? Math.max(...rets) : 0,
      worst: b.length ? Math.min(...rets) : 0,
      dipDaysPerYear: b.length ? mean(b.map((x) => x.dipDays)) : 0,
      cls,
    };
  });

  // Rolling 3-month seasons: compound the 3 consecutive monthly returns (wrapping into the next year).
  const byKey = new Map(bars.map((b) => [b.key, b]));
  const keyOf = (y: number, m: number) => `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
  const windows: SeasonWindow[] = MONTH_NAMES.map((_, s) => {
    const res: number[] = [];
    const yearsSeen = new Set(bars.map((b) => b.year));
    for (const y of yearsSeen) {
      const parts = [0, 1, 2].map((o) => byKey.get(keyOf(y, s + o)));
      if (parts.every(Boolean)) res.push((parts.reduce((p, b) => p * (1 + b!.ret / 100), 1) - 1) * 100);
    }
    const up = res.filter((x) => x > 0).length;
    return { start: s, label: `${MONTH_NAMES[s]}–${MONTH_NAMES[(s + 2) % 12]}`, years: res.length, up, upRate: res.length ? (up / res.length) * 100 : 0, avg: res.length ? mean(res) : 0 };
  });

  // Worst fall from a peak (closes) and how long it took to get back.
  let peak = rows[0].c;
  let peakI = 0;
  let maxDd = 0;
  let ddPeakI = 0;
  let ddTroughI = 0;
  rows.forEach((r, i) => {
    if (r.c > peak) {
      peak = r.c;
      peakI = i;
    }
    const dd = (r.c / peak - 1) * 100;
    if (dd < maxDd) {
      maxDd = dd;
      ddPeakI = peakI;
      ddTroughI = i;
    }
  });
  let recoveryDays: number | null = null;
  for (let i = ddTroughI + 1; i < rows.length; i++) {
    if (rows[i].c >= rows[ddPeakI].c) {
      recoveryDays = i - ddTroughI;
      break;
    }
  }

  const dailyRets = rows.slice(1).map((r, i) => (r.c / rows[i].c - 1) * 100);

  return {
    from: first.d,
    to: last.d,
    years,
    cagr: years > 0 ? ((last.c / first.c) ** (1 / years) - 1) * 100 : 0,
    vol: stdev(dailyRets) * Math.sqrt(252),
    maxDd,
    maxDdPeak: rows[ddPeakI].d,
    maxDdTrough: rows[ddTroughI].d,
    recoveryDays,
    bars,
    months,
    windows,
    overallAvgAbs,
    dipFall,
  };
}

// ───────────────────────────── Dip-buy, no stop-loss ─────────────────────────────

export type EntryKind = 'day' | 'limit' | 'high' | 'ladder' | 'grid';

export const ENTRY_KINDS: { id: EntryKind; name: string; rule: (fall: number) => string }[] = [
  { id: 'day', name: 'One-day fall', rule: (f) => `Buy at the close of any day that closes ${f}% or more below the day before.` },
  { id: 'limit', name: 'Limit buy below yesterday', rule: (f) => `Keep a buy order ${f}% below the previous close every day: with “Daily high” it fills when the day's low gets there (at the open if the day opens below it); with “Close” it fills at the close only if the close is at or below it.` },
  { id: 'high', name: `Fall from ${HIGH_LOOKBACK}-day high`, rule: (f) => `Buy at the close on the day the close first drops ${f}% or more below the highest close of the last ${HIGH_LOOKBACK} days (it re-arms once the close is back above that level).` },
  { id: 'ladder', name: 'Ladder', rule: (f) => `First buy as in “Fall from ${HIGH_LOOKBACK}-day high”; while any ladder lot is open, buy another lot each time the close is ${f}% or more below the last buy.` },
  { id: 'grid', name: 'Grid (re-buy after each sale)', rule: (f) => `Buy at the close when it is ${f}% or more below the last buy or the last sale, whichever came later. With nothing open, that level follows the highest close since, so it buys ${f}% pullbacks in a rise too.` },
];

/** Which months the strategy may buy in. */
export type SeasonFilter = 'all' | 'noFalling' | 'rangeOnly' | 'bullish';

/** What has to reach the target for a sale: the daily high (sell at the target price) or the close (sell at the close). */
export type FillRule = 'high' | 'close';

export interface Variant {
  kind: EntryKind;
  fall: number;
  target: number;
  season: SeasonFilter;
  fill: FillRule;
}

export const variantId = (v: Variant) => `${v.kind}-${v.fall}-${v.target}-${v.season}-${v.fill}`;

export type DipOutcome = 'target' | 'open' | 'skipped';

export interface DipTrade {
  buyDate: string;
  buyPrice: number;
  units: number;
  invested: number;
  cashBefore: number;
  sellDate: string | null;
  sellPrice: number | null;
  days: number | null;
  calDays: number | null;
  profit: number;
  /** Lowest low while held, % below the buy price. */
  worstDip: number;
  outcome: DipOutcome;
}

export interface DipMonth {
  month: string;
  sold: number;
  bought: number;
  profit: number;
  /** Pool (cash + open trades at cost) at the start and end of the month. */
  start: number;
  end: number;
  /** Open trades at their month-end close. */
  endMarket: number;
}

export interface DipYear {
  year: number;
  bought: number;
  sold: number;
  skipped: number;
  profit: number;
  start: number;
  end: number;
}

export interface DipResult {
  variant: Variant;
  trades: DipTrade[];
  signals: number;
  taken: number;
  closed: number;
  open: number;
  skipped: number;
  profit: number;
  unrealised: number;
  avgDays: number;
  medianDays: number;
  maxDays: number;
  worstDip: number;
  maxDeployed: number;
  maxOpen: number;
  /** Worst fall of the pool with open trades at market, %. */
  worstMarketDd: number;
  months: DipMonth[];
  years: DipYear[];
  goalMonths: number;
  profitMonths: number;
  emptyMonths: number;
  avgMonth: number;
  /** Average lots sold at target a month. */
  salesPerMonth: number;
  medianMonth: number;
  finalPool: number;
}

const calDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** `bullish`: for each month 0–11, whether it is one of the ETF's bullish months (used by the 'bullish' season). */
export function runDip(raw: HRow[], v: Variant, monthClass: MonthClass[], bullish?: boolean[]): DipResult {
  const rows = clean(raw);
  const goal = (CAPITAL * MONTHLY_GOAL_PCT) / 100;
  let cash = CAPITAL;
  const open: { t: DipTrade; i: number; ladder: boolean; slot: number }[] = [];
  const slotCash = Array.from({ length: SLOTS }, () => PER_TRADE);
  const trades: DipTrade[] = [];
  let signals = 0;
  let armed = true;
  let lastLadderBuy: number | null = null;
  let gridRef = rows[0].c;

  const months: DipMonth[] = [];
  const years: DipYear[] = [];
  let curM: DipMonth | null = null;
  let curY: DipYear | null = null;
  let peakMkt = CAPITAL;
  let worstMarketDd = 0;
  let maxDeployed = 0;
  let maxOpen = 0;

  const allowed = (d: string) => {
    if (v.season === 'all') return true;
    const m = Number(d.slice(5, 7)) - 1;
    if (v.season === 'bullish') return bullish?.[m] ?? false;
    const c = monthClass[m];
    return v.season === 'noFalling' ? c !== 'Falling' : c === 'Range bound';
  };

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const atCost = () => cash + open.reduce((s, o) => s + o.t.invested, 0);
    const mk = r.d.slice(0, 7);
    if (!curM || curM.month !== mk) {
      const p = atCost();
      curM = { month: mk, sold: 0, bought: 0, profit: 0, start: p, end: p, endMarket: p };
      months.push(curM);
    }
    const yr = Number(r.d.slice(0, 4));
    if (!curY || curY.year !== yr) {
      const p = atCost();
      curY = { year: yr, bought: 0, sold: 0, skipped: 0, profit: 0, start: p, end: p };
      years.push(curY);
    }

    // Exits first: a lot bought before today sells at its target when the day's high reaches it.
    let soldAt: number | null = null;
    for (let k = open.length - 1; k >= 0; k--) {
      const o = open[k];
      const tp = o.t.buyPrice * (1 + v.target / 100);
      o.t.worstDip = Math.min(o.t.worstDip, (r.l / o.t.buyPrice - 1) * 100);
      const hit = v.fill === 'high' ? r.h >= tp : r.c >= tp;
      if (hit) {
        const px = v.fill === 'high' ? tp : r.c;
        const value = o.t.units * px;
        o.t.sellDate = r.d;
        o.t.sellPrice = px;
        soldAt = px;
        o.t.days = i - o.i;
        o.t.calDays = calDays(o.t.buyDate, r.d);
        o.t.profit = value - o.t.invested;
        o.t.outcome = 'target';
        cash += value;
        slotCash[o.slot] += value;
        curM.sold++;
        curM.profit += o.t.profit;
        curY.sold++;
        curY.profit += o.t.profit;
        open.splice(k, 1);
      }
    }
    if (!open.some((o) => o.ladder)) lastLadderBuy = null;

    if (soldAt !== null) gridRef = soldAt;
    if (!open.length) gridRef = Math.max(gridRef, r.c);

    // Entry at the close (a limit buy fills during the day).
    let signal = false;
    let ladderLot = false;
    let px = r.c;
    if (i > 0) {
      if (v.kind === 'grid') {
        signal = r.c <= gridRef * (1 - v.fall / 100);
      } else if (v.kind === 'limit') {
        const lim = rows[i - 1].c * (1 - v.fall / 100);
        if (v.fill === 'high') {
          signal = r.l <= lim;
          px = Math.min(r.o > 0 ? r.o : lim, lim);
        } else signal = r.c <= lim;
      } else if (v.kind === 'day') {
        signal = (r.c / rows[i - 1].c - 1) * 100 <= -v.fall;
      } else {
        const lo = Math.max(0, i - HIGH_LOOKBACK);
        let hi = 0;
        for (let j = lo; j < i; j++) hi = Math.max(hi, rows[j].c);
        const below = r.c <= hi * (1 - v.fall / 100);
        const fresh = below && armed;
        armed = !below;
        if (v.kind === 'high') signal = fresh;
        else if (lastLadderBuy === null) {
          signal = fresh;
          ladderLot = signal;
        } else if (r.c <= lastLadderBuy * (1 - v.fall / 100)) {
          signal = true;
          ladderLot = true;
        }
      }
    }
    if (signal && allowed(r.d)) {
      signals++;
      const busy = new Set(open.map((o) => o.slot));
      const slot = slotCash.findIndex((c, j) => !busy.has(j) && c >= px);
      const units = slot < 0 ? 0 : Math.floor(slotCash[slot] / px);
      const t: DipTrade = { buyDate: r.d, buyPrice: px, units, invested: units * px, cashBefore: cash, sellDate: null, sellPrice: null, days: null, calDays: null, profit: 0, worstDip: 0, outcome: 'open' };
      if (units > 0) {
        cash -= t.invested;
        slotCash[slot] -= t.invested;
        open.push({ t, i, ladder: ladderLot, slot });
        if (ladderLot) lastLadderBuy = px;
        curM.bought++;
        curY.bought++;
      } else {
        t.outcome = 'skipped';
        t.units = 0;
        t.invested = 0;
        curY.skipped++;
      }
      // A skipped grid level still moves the grid, so it doesn't fire again every day.
      if (v.kind === 'grid') gridRef = px;
      trades.push(t);
    }

    const deployed = open.reduce((s, o) => s + o.t.invested, 0);
    const market = cash + open.reduce((s, o) => s + o.t.units * r.c, 0);
    maxDeployed = Math.max(maxDeployed, deployed);
    maxOpen = Math.max(maxOpen, open.length);
    peakMkt = Math.max(peakMkt, market);
    worstMarketDd = Math.min(worstMarketDd, (market / peakMkt - 1) * 100);
    curM.end = cash + deployed;
    curM.endMarket = market;
    curY.end = cash + deployed;
  }

  const lastClose = rows[rows.length - 1].c;
  for (const o of open) o.t.days = rows.length - 1 - o.i;
  const taken = trades.filter((t) => t.outcome !== 'skipped');
  const closed = taken.filter((t) => t.outcome === 'target');
  const held = closed.map((t) => t.days!);
  const monthProfits = months.map((m) => m.profit);
  const profit = closed.reduce((s, t) => s + t.profit, 0);

  return {
    variant: v,
    trades,
    signals,
    taken: taken.length,
    closed: closed.length,
    open: open.length,
    skipped: trades.length - taken.length,
    profit,
    unrealised: open.reduce((s, o) => s + o.t.units * lastClose - o.t.invested, 0),
    avgDays: held.length ? mean(held) : 0,
    medianDays: held.length ? median(held) : 0,
    maxDays: Math.max(0, ...taken.map((t) => t.days ?? 0)),
    worstDip: Math.min(0, ...taken.map((t) => t.worstDip)),
    maxDeployed,
    maxOpen,
    worstMarketDd,
    months,
    years,
    goalMonths: monthProfits.filter((p) => p >= goal).length,
    profitMonths: monthProfits.filter((p) => p > 0).length,
    emptyMonths: months.filter((m) => m.sold === 0).length,
    avgMonth: months.length ? profit / months.length : 0,
    salesPerMonth: months.length ? closed.length / months.length : 0,
    medianMonth: monthProfits.length ? median(monthProfits) : 0,
    finalPool: cash + open.reduce((s, o) => s + o.t.invested, 0),
  };
}

/** Every entry × fall × target for one season filter. */
export function runGrid(rows: HRow[], monthClass: MonthClass[], season: SeasonFilter, fill: FillRule, bullish?: boolean[]): DipResult[] {
  const out: DipResult[] = [];
  for (const k of ENTRY_KINDS) for (const f of FALLS) for (const t of DIP_TARGETS) out.push(runDip(rows, { kind: k.id, fall: f, target: t, season, fill }, monthClass, bullish));
  return out;
}

/** Target hits a month needed for the income goal at a given target. */
export const hitsNeeded = (target: number) => Math.ceil((CAPITAL * MONTHLY_GOAL_PCT) / 100 / ((PER_TRADE * target) / 100));
