// Pool simulation: every EMA 9/26 + RSI signal of the ★ ETFs becomes a trade sized as a fixed slice of the
// current pool. Proceeds go back into the pool, so later trades compound. Exit rules are interchangeable.
import type { HRow } from '../analysis/history';
import { ema, runStRsiFlip } from './stRsiFlip';

export type RuleId = 'hold' | 'holdExcl' | 'time15' | 'sl2' | 'ema' | 'targetEma';

/** The EMA pair of the entry and of the "EMA fast < EMA slow" exit. */
export interface EmaPair {
  fast: number;
  slow: number;
}
export const DEFAULT_PAIR: EmaPair = { fast: 9, slow: 26 };

export const rulesFor = (t: number, { fast, slow }: EmaPair = DEFAULT_PAIR): { id: RuleId; label: string; desc: string }[] => [
  { id: 'hold', label: `+${t}% target, hold until hit`, desc: `Sell the day the daily high reaches +${t}%. A trade that never gets there stays open at cost.` },
  { id: 'holdExcl', label: `+${t}% target, hold until hit — skip the never-hit trades`, desc: `Same, but the signals that never reached +${t}% are dropped as if never taken. Needs hindsight, so it cannot be followed in real time.` },
  { id: 'time15', label: `+${t}% target or sell at day 15`, desc: `Sell at +${t}%; otherwise sell at the close of trading day 15 whatever the loss.` },
  { id: 'sl2', label: `+${t}% target or −2% stop-loss`, desc: `Sell at +${t}% or at −2%, whichever the daily high / low reaches first. If both fall on one day the stop counts first.` },
  { id: 'ema', label: `Sell when EMA ${fast} < EMA ${slow} (no target)`, desc: `Sell at the close of the first day EMA ${fast} closes below EMA ${slow}. The target does not apply.` },
  { id: 'targetEma', label: `+${t}% target or EMA ${fast} < EMA ${slow}`, desc: `Sell at +${t}%, or at the close of the first day EMA ${fast} closes below EMA ${slow}, whichever comes first.` },
];

export type Outcome = 'target' | 'stop' | 'time' | 'ema' | 'open' | 'skipped';

export interface Trade {
  n: number;
  date: string;
  symbol: string;
  price: number;
  poolBefore: number;
  invested: number;
  outcome: Outcome;
  exitDate?: string;
  days?: number;
  exitPrice?: number;
  retPct?: number;
  sellValue?: number;
  pnl?: number;
  /** Why the trade sold (or why it has not). */
  condition?: string;
}

export interface YearRow {
  year: number;
  signals: number;
  taken: number;
  skipped: number;
  targets: number;
  otherExits: number;
  start: number;
  end: number;
  pnl: number;
  growth: number;
  /** CAGR from the first buy to this year-end (or the last data day). */
  cagr: number;
}

/** Pool at the end of one calendar month (open trades at cost), for the month-by-month line. */
export interface MonthRow {
  /** `YYYY-MM` */
  month: string;
  end: number;
}

export interface SimResult {
  trades: Trade[];
  years: YearRow[];
  months: MonthRow[];
  final: number;
  totalPct: number;
  taken: number;
  skipped: number;
  open: number;
  targets: number;
  otherExits: number;
  avgDays: number;
  maxDays: number;
  maxDrawdown: number;
  /** Compound annual growth from the first buy to the last day of data. */
  cagr: number;
}

export interface SymbolData {
  symbol: string;
  rows: HRow[];
}

export interface Sig {
  symbol: string;
  date: string;
  rows: HRow[];
  i: number;
  fast: (number | null)[];
  slow: (number | null)[];
  /** Entry-filter readings on the signal day; null when there is not enough history to compute them. */
  /** The EMA pair in `fast` / `slow`, for the exit wording; 9/26 when left out. */
  pair?: EmaPair;
  regimeOk: boolean | null;
  trendOk: boolean | null;
  adx: number | null;
  /** Signal-day volume ÷ the average of the 20 days before it; null when volume is missing (zero) around the signal. */
  relVol: number | null;
}

export const STOP = 0.02;
export const TIME_DAYS = 15;

export interface Exit {
  j: number;
  price: number;
  kind: Exclude<Outcome, 'open' | 'skipped'>;
}

/** A custom exit: for a signal, the bar it is sold on (or null: still open). Used by the research pages. */
export type ExitFn = (s: Sig, target: number) => Exit | null;

export function exitFor(rule: RuleId | ExitFn, s: Sig, target: number): Exit | null {
  if (typeof rule === 'function') return rule(s, target);
  const { rows, i, fast, slow } = s;
  const p = rows[i].c;
  const goal = p * (1 + target / 100);
  const floor = p * (1 - STOP);
  const last = rule === 'time15' ? Math.min(rows.length - 1, i + TIME_DAYS) : rows.length - 1;
  for (let j = i + 1; j <= last; j++) {
    const r = rows[j];
    if (rule === 'sl2' && r.l <= floor) return { j, price: floor, kind: 'stop' };
    if (rule !== 'ema' && r.h >= goal) return { j, price: goal, kind: 'target' };
    if ((rule === 'ema' || rule === 'targetEma') && fast[j] != null && slow[j] != null && fast[j]! < slow[j]!) return { j, price: r.c, kind: 'ema' };
  }
  if (rule === 'time15' && i + TIME_DAYS < rows.length) return { j: i + TIME_DAYS, price: rows[i + TIME_DAYS].c, kind: 'time' };
  return null;
}

/** Optional entry filters layered on the EMA 9/26 + RSI signal. */
export interface Filters {
  /** Market regime: the benchmark ETF closes above its 200-day average. */
  regime: boolean;
  /** ETF trend: the ETF itself closes above its own 200-day average. */
  trend: boolean;
  /** ADX(14) of the ETF is above ADX_MIN, i.e. a real trend rather than chop. */
  adx: boolean;
  /** Signal-day volume is at least VOL_MIN × its 20-day average. */
  volume: boolean;
}

export const MARKET = 'NIFTYBEES';
export const TREND_DAYS = 200;
export const ADX_DAYS = 14;
export const ADX_MIN = 20;
export const VOL_DAYS = 20;
export const VOL_MIN = 1.5;

export const NO_FILTERS: Filters = { regime: false, trend: false, adx: false, volume: false };

/** `base`: the signal the filters sit on, for the no-filter row. */
export const filterLabel = (f: Filters, base = 'EMA + RSI'): string => {
  const parts = [f.regime && 'Market regime', f.trend && 'ETF trend', f.adx && 'ADX', f.volume && 'Volume'].filter(Boolean);
  return parts.length ? parts.join(' + ') : `${base} only (no filter)`;
};

/** Every on/off combination of the three filters, none first. */
const bits = (m: number) => [m & 1, m & 2, m & 4, m & 8].filter(Boolean).length;
export const FILTER_COMBOS: Filters[] = Array.from({ length: 16 }, (_, m) => m)
  .sort((a, b) => bits(a) - bits(b) || a - b)
  .map((m) => ({ regime: !!(m & 1), trend: !!(m & 2), adx: !!(m & 4), volume: !!(m & 8) }));

export const sameFilters = (a: Filters, b: Filters) => a.regime === b.regime && a.trend === b.trend && a.adx === b.adx && a.volume === b.volume;

export const passes = (s: Sig, f: Filters, volMin = VOL_MIN) =>
  (!f.regime || s.regimeOk === true) && (!f.trend || s.trendOk === true) && (!f.adx || (s.adx != null && s.adx > ADX_MIN)) && (!f.volume || (s.relVol != null && s.relVol >= volMin));

export const applyFilters = (sigs: Sig[], f: Filters, volMin = VOL_MIN) => sigs.filter((s) => passes(s, f, volMin));

/** Signal-day volume relative to the previous 20 days; null when the day or most of the window has no volume. */
export function relVolume(rows: HRow[], i: number): number | null {
  if (i < VOL_DAYS || !(rows[i].v > 0)) return null;
  let sum = 0;
  let n = 0;
  for (let k = i - VOL_DAYS; k < i; k++) if (rows[k].v > 0) { sum += rows[k].v; n++; }
  return n >= VOL_DAYS * 0.75 ? rows[i].v / (sum / n) : null;
}

export function sma(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  let sum = 0;
  for (let i = 0; i < rows.length; i++) {
    sum += rows[i].c;
    if (i >= period) sum -= rows[i - period].c;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Wilder's ADX; the first value appears after 2 × period − 1 bars. */
export function adx(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  if (rows.length < 2 * period) return out;
  const tr: number[] = [0];
  const pdm: number[] = [0];
  const mdm: number[] = [0];
  for (let i = 1; i < rows.length; i++) {
    const up = rows[i].h - rows[i - 1].h;
    const dn = rows[i - 1].l - rows[i].l;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
    tr.push(Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c)));
  }
  let sTr = 0;
  let sP = 0;
  let sM = 0;
  for (let i = 1; i <= period; i++) {
    sTr += tr[i];
    sP += pdm[i];
    sM += mdm[i];
  }
  const dx: number[] = [];
  const dxAt = () => {
    const pi = sTr ? (100 * sP) / sTr : 0;
    const mi = sTr ? (100 * sM) / sTr : 0;
    return pi + mi ? (100 * Math.abs(pi - mi)) / (pi + mi) : 0;
  };
  dx[period] = dxAt();
  for (let i = period + 1; i < rows.length; i++) {
    sTr = sTr - sTr / period + tr[i];
    sP = sP - sP / period + pdm[i];
    sM = sM - sM / period + mdm[i];
    dx[i] = dxAt();
  }
  let a = 0;
  for (let i = period; i < 2 * period; i++) a += dx[i];
  a /= period;
  out[2 * period - 1] = a;
  for (let i = 2 * period; i < rows.length; i++) {
    a = (a * (period - 1) + dx[i]) / period;
    out[i] = a;
  }
  return out;
}

/** A signal engine: one ETF's daily rows in, its signal dates out (e.g. `runStRsiFlip`, `runMtfVolRsi`). */
export type SignalEngine = (rows: HRow[]) => { signals: { date: string }[] };

/** Every signal of every ★ ETF, oldest first, tagged with the three filter readings. `all` is the full ETF set so the benchmark is available even when it is excluded from trading. */
export function collectSignals(data: SymbolData[], all: SymbolData[] = data, engine: SignalEngine = runStRsiFlip, pair: EmaPair = DEFAULT_PAIR): Sig[] {
  const out: Sig[] = [];
  const mRows = all.find((d) => d.symbol === MARKET)?.rows ?? [];
  const mSma = sma(mRows, TREND_DAYS);
  /** Index of the last benchmark bar on or before `date`. */
  const mAt = (date: string) => {
    let lo = 0;
    let hi = mRows.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (mRows[mid].d <= date) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  };
  for (const { symbol, rows } of data) {
    const at = new Map(rows.map((r, i) => [r.d, i]));
    // The EMA exit ("EMA fast < EMA slow") uses the same pair as the entry.
    const fast = ema(rows, pair.fast);
    const slow = ema(rows, pair.slow);
    const own = sma(rows, TREND_DAYS);
    const dmi = adx(rows, ADX_DAYS);
    for (const sg of engine(rows).signals) {
      const i = at.get(sg.date);
      if (i == null) continue;
      const m = mAt(sg.date);
      out.push({
        symbol, date: sg.date, rows, i, fast, slow, pair,
        regimeOk: m >= 0 && mSma[m] != null ? mRows[m].c > mSma[m]! : null,
        trendOk: own[i] != null ? rows[i].c > own[i]! : null,
        adx: dmi[i],
        relVol: relVolume(rows, i),
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : a.date.localeCompare(b.date)));
}

/** Largest share of the free cash one signal may take when it is the only signal that day. */
export const SOLO_MAX = 0.5;

export function exitCondition(kind: Outcome, target: number, exitPrice?: number, pair: EmaPair = DEFAULT_PAIR): string {
  switch (kind) {
    case 'target': return `Daily high reached +${target}% above the buy close ${exitPrice == null ? '' : ` (sell at ${exitPrice.toFixed(2)})`}`;
    case 'stop': return `Daily low fell to −${STOP * 100}% below the buy close ${exitPrice == null ? '' : ` (stop at ${exitPrice.toFixed(2)})`}`;
    case 'time': return `+${target}% not hit within ${TIME_DAYS} trading days — sold at day-${TIME_DAYS} close`;
    case 'ema': return `EMA ${pair.fast} closed below EMA ${pair.slow} — sold at that close`;
    case 'open': return `Still open: +${target}% not reached (no other exit rule applies)`;
    default: return 'Not enough free cash for a full slice on the signal day';
  }
}

/** Class-based sizing (Smart page): every class with a signal that day takes its share % of the free cash, split equally across
 * its signals. If the shares of the classes with a signal add up to more than 100%, they are scaled down to fit. */
export interface ClassSizing {
  classOf: (symbol: string) => number;
  share: Record<number, number>;
}

/** Portfolio pick rules applied on each signal day before sizing. Signals passed over are logged as skipped with the reason. */
export interface DayPick {
  /** Most buys on one day; the best-ranked signals are bought first. */
  perDay?: number;
  /** Category of a symbol: a signal is passed over while a trade in the same category is open (or was bought earlier that day). */
  groupOf?: (symbol: string) => string;
  /** Lower first: the order the day's signals are considered in. */
  rank?: (s: Sig) => number;
  /** Slot sizing: the starting pool is split into this many equal slots. A trade takes one free slot's whole money and
   * its sale returns to that slot, so at most `slots` trades are open at once and a signal waits for a slot to free up.
   * Replaces `alloc` and "All cash, split". */
  slots?: number;
}

/**
 * `alloc` is the share of the pool (free cash + open trades at cost) each trade takes, in percent. A signal is skipped when the free cash
 * cannot cover a full slice. With `alloc` 0 all free cash goes into the day's signals, split equally (a lone signal takes at most SOLO_MAX),
 * or, when `classes` is given, split by class share (see ClassSizing).
 */
export function simulate(sigs: Sig[], rule: RuleId | ExitFn, capital: number, target: number, alloc = 0, classes?: ClassSizing, pick?: DayPick): SimResult {
  const planned = sigs.map((s) => ({ s, x: exitFor(rule, s, target) })).filter((p) => !(rule === 'holdExcl' && !p.x));
  let cash = capital;
  const open: { exitDate: string | null; invested: number; sell: number; group?: string; slot?: number }[] = [];
  const k = pick?.slots && pick.slots > 0 ? Math.floor(pick.slots) : 0;
  const slotCash: number[] = Array.from({ length: k }, () => Math.floor((capital / k) * 100) / 100);
  const trades: Trade[] = [];
  let n = 0;
  const settle = (upTo: string) => {
    for (const o of open.filter((q) => q.exitDate && q.exitDate <= upTo)) {
      cash += o.sell;
      if (o.slot != null) slotCash[o.slot] += o.sell;
      open.splice(open.indexOf(o), 1);
    }
  };
  // All free cash goes into the day's signals, split equally; a lone signal takes at most half of it.
  for (let g = 0; g < planned.length; ) {
    let h = g;
    while (h < planned.length && planned[h].s.date === planned[g].s.date) h++;
    let day = planned.slice(g, h);
    g = h;
    settle(day[0].s.date);
    const poolBefore = cash + open.reduce((a, o) => a + o.invested, 0);
    if (pick) {
      // Pick rules: best-ranked first; a signal is passed over when its category is held or the day's buys are used up.
      const rank = pick.rank;
      if (rank) day = [...day].sort((a, b) => rank(a.s) - rank(b.s) || a.s.symbol.localeCompare(b.s.symbol));
      const held = new Set(open.map((o) => o.group).filter(Boolean));
      const kept: typeof day = [];
      for (const p of day) {
        const grp = pick.groupOf?.(p.s.symbol);
        const why = grp && held.has(grp) ? `A ${grp} ETF is already held` : pick.perDay && kept.length >= pick.perDay ? `Only ${pick.perDay} buy${pick.perDay > 1 ? 's' : ''} a day: another ETF ranked first` : '';
        if (why) {
          trades.push({ date: p.s.date, symbol: p.s.symbol, price: p.s.rows[p.s.i].c, poolBefore, n: 0, invested: 0, outcome: 'skipped', condition: why });
          continue;
        }
        if (grp) held.add(grp);
        kept.push(p);
      }
      day = kept;
      if (!day.length) continue;
    }
    const split = cash >= 1 ? Math.round(cash * Math.min(1 / day.length, SOLO_MAX) * 100) / 100 : 0;
    const slice = Math.round(poolBefore * (alloc / 100) * 100) / 100;
    const byClass = classes && !alloc ? classSplit(day.map((p) => p.s.symbol), cash, classes) : null;
    const busy = new Set(open.map((o) => o.slot));
    for (const { s, x } of day) {
      const slot = k ? slotCash.findIndex((c, j) => !busy.has(j) && c >= 1) : -1;
      if (k && slot < 0) {
        trades.push({ date: s.date, symbol: s.symbol, price: s.rows[s.i].c, poolBefore, n: 0, invested: 0, outcome: 'skipped', condition: `All ${k} slots are in open trades` });
        continue;
      }
      const each = k ? slotCash[slot] : alloc > 0 ? (cash + 0.005 >= slice && slice >= 1 ? Math.min(slice, cash) : 0) : byClass ? byClass(s.symbol) : split;
      const price = s.rows[s.i].c;
      const base = { date: s.date, symbol: s.symbol, price, poolBefore };
      if (!each) {
        const zero = byClass && !classes!.share[classes!.classOf(s.symbol)];
        trades.push({ ...base, n: 0, invested: 0, outcome: 'skipped', condition: zero ? 'Its class has a 0% share of the pool' : exitCondition('skipped', target) });
        continue;
      }
      cash -= each;
      n++;
      const at = k ? slot : undefined;
      if (k) {
        slotCash[slot] = 0;
        busy.add(slot);
      }
      if (x) {
        const sell = (each * x.price) / price;
        const exitDate = s.rows[x.j].d;
        open.push({ exitDate, invested: each, sell, group: pick?.groupOf?.(s.symbol), slot: at });
        trades.push({ ...base, n, invested: each, outcome: x.kind, exitDate, days: x.j - s.i, exitPrice: x.price, retPct: (x.price / price - 1) * 100, sellValue: sell, pnl: sell - each, condition: exitCondition(x.kind, target, x.price, s.pair) });
      } else {
        open.push({ exitDate: null, invested: each, sell: each, group: pick?.groupOf?.(s.symbol), slot: at });
        trades.push({ ...base, n, invested: each, outcome: 'open', condition: exitCondition('open', target) });
      }
    }
  }
  const taken = trades.filter((t) => t.outcome !== 'skipped');
  const closed = taken.filter((t) => t.outcome !== 'open');

  const poolAt = (d: string) => capital + closed.filter((t) => t.exitDate! <= d).reduce((a, t) => a + t.pnl!, 0);
  const startDate = trades[0]?.date ?? '';
  const lastData = sigs.reduce((m, q) => (q.rows[q.rows.length - 1].d > m ? q.rows[q.rows.length - 1].d : m), '');
  const cagrTo = (value: number, end: string) => {
    const to = end < lastData ? end : lastData;
    const yrs = (Date.parse(to) - Date.parse(startDate)) / (365.25 * 864e5);
    return yrs > 0 ? ((value / capital) ** (1 / yrs) - 1) * 100 : 0;
  };
  const first = trades.length ? Number(trades[0].date.slice(0, 4)) : new Date().getFullYear();
  const lastYear = new Date().getFullYear();
  const years: YearRow[] = [];
  let prev = capital;
  for (let y = first; y <= lastYear; y++) {
    const ys = trades.filter((t) => t.date.startsWith(String(y)));
    const cl = closed.filter((t) => t.exitDate!.startsWith(String(y)));
    const end = poolAt(`${y}-12-31`);
    const targets = cl.filter((t) => t.outcome === 'target').length;
    years.push({ year: y, signals: ys.length, taken: ys.filter((t) => t.outcome !== 'skipped').length, skipped: ys.filter((t) => t.outcome === 'skipped').length, targets, otherExits: cl.length - targets, start: prev, end, pnl: end - prev, growth: (end / prev - 1) * 100, cagr: cagrTo(end, `${y}-12-31`) });
    prev = end;
  }
  const final = prev;
  const months: MonthRow[] = [];
  if (trades.length) {
    const lastMonth = (lastData || new Date().toISOString().slice(0, 10)).slice(0, 7);
    for (let y = first, m = Number(startDate.slice(5, 7)); ; m++) {
      if (m > 12) { y++; m = 1; }
      const key = `${y}-${String(m).padStart(2, '0')}`;
      if (key > lastMonth) break;
      months.push({ month: key, end: poolAt(`${key}-31`) });
    }
  }

  // Worst fall of the pool, open trades valued at each day's close.
  const closeOn = new Map<string, Map<string, number>>();
  const dates = new Set<string>();
  for (const s of sigs) {
    if (!closeOn.has(s.symbol)) {
      closeOn.set(s.symbol, new Map(s.rows.map((r) => [r.d, r.c])));
      for (const r of s.rows) dates.add(r.d);
    }
  }
  let peak = capital;
  let maxDrawdown = 0;
  const book = [...taken].sort((a, b) => a.date.localeCompare(b.date));
  for (const d of [...dates].sort()) {
    if (d < (book[0]?.date ?? '')) continue;
    let v = capital;
    for (const t of book) {
      if (t.date > d) break;
      if (t.exitDate && t.exitDate <= d) v += t.pnl!;
      else {
        const c = closeOn.get(t.symbol)?.get(d);
        if (c) v += t.invested * (c / t.price - 1);
      }
    }
    peak = Math.max(peak, v);
    maxDrawdown = Math.min(maxDrawdown, (v / peak - 1) * 100);
  }

  const days = closed.map((t) => t.days!);
  return {
    trades,
    years,
    months,
    final,
    totalPct: (final / capital - 1) * 100,
    taken: taken.length,
    skipped: trades.length - taken.length,
    open: taken.length - closed.length,
    targets: closed.filter((t) => t.outcome === 'target').length,
    otherExits: closed.filter((t) => t.outcome !== 'target').length,
    avgDays: days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0,
    maxDays: days.length ? Math.max(...days) : 0,
    maxDrawdown,
    cagr: cagrTo(final, lastData),
  };
}

/** Rupees per signal for one day under class sizing: each class with a signal gets share% of `cash` (scaled to fit 100%), split equally. */
function classSplit(symbols: string[], cash: number, c: ClassSizing): (symbol: string) => number {
  const count = new Map<number, number>();
  for (const sym of symbols) count.set(c.classOf(sym), (count.get(c.classOf(sym)) ?? 0) + 1);
  const want = [...count.keys()].reduce((a, k) => a + Math.max(0, c.share[k] ?? 0), 0);
  const scale = want > 100 ? 100 / want : 1;
  return (sym) => {
    const k = c.classOf(sym);
    const amt = Math.floor(((cash * Math.max(0, c.share[k] ?? 0) * scale) / 100 / count.get(k)!) * 100) / 100;
    return cash >= 1 && amt >= 1 ? amt : 0;
  };
}

/** The ETFs dropped after the first backtest (deepest drawdowns / weakest results); excluded by default, a hindsight choice that can be switched back on. */
export const DEFAULT_EXCLUDED = ['GOLDBEES', 'MAKEINDIA', 'MID150BEES', 'MOLOWVOL', 'MOMOMENTUM', 'NV20BEES', 'PSUBNKBEES', 'SENSEXIETF', 'SILVERBEES'];
