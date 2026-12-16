// Pool simulation: every signal of the ★ ETFs becomes a trade in one of the pool's equal slots (DEFAULT_SLOTS). A slot keeps
// its own money: a sale goes back to the same slot, so later trades in it compound. Exit rules are interchangeable.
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
  /** Skipped signals only: the trade as it would have gone had it been taken, on an equal share of the pool that day
   * (pool before ÷ slots), sold by the same exit rule. Not counted in the pool, the years or any total. */
  ifTaken?: IfTaken;
}

export interface IfTaken {
  invested: number;
  outcome: Exclude<Outcome, 'skipped'>;
  exitDate?: string;
  days?: number;
  exitPrice?: number;
  retPct?: number;
  sellValue?: number;
  pnl?: number;
  condition: string;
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
  /** The benchmark closes above its MARKET_SHORT_DAYS-day average on the signal day; null before that average exists. */
  marketShortOk?: boolean | null;
  /** The ETF's underlying index or asset (read from its NAV) is above its UNDERLYING_DAYS-day average on the signal day; null before that average exists. */
  underlyingOk?: boolean | null;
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
  /** Banking ETFs only: the benchmark closes above its MARKET_SHORT_DAYS-day average. Other ETFs always pass. */
  bankMarket: boolean;
  /** Every ETF but banking ones: its underlying index or asset (the ETF's NAV) is above its UNDERLYING_DAYS-day average. Banking ETFs always pass. */
  underlying: boolean;
}

export const MARKET = 'NIFTYBEES';
export const TREND_DAYS = 200;
export const ADX_DAYS = 14;
export const ADX_MIN = 20;
export const VOL_DAYS = 20;
export const VOL_MIN = 1.5;
/** The shorter benchmark average used by the banking filter (`Filters.bankMarket`). */
export const MARKET_SHORT_DAYS = 50;
/** The average the underlying filter (`Filters.underlying`) compares the ETF's NAV with. */
export const UNDERLYING_DAYS = 50;

export const NO_FILTERS: Filters = { regime: false, trend: false, adx: false, volume: false, bankMarket: false, underlying: false };

/** `base`: the signal the filters sit on, for the no-filter row. */
export const filterLabel = (f: Filters, base = 'EMA + RSI'): string => {
  const parts = [f.regime && 'Market regime', f.trend && 'ETF trend', f.adx && 'ADX', f.volume && 'Volume', f.bankMarket && `Banking: market ${MARKET_SHORT_DAYS}-day`, f.underlying && `Others: underlying ${UNDERLYING_DAYS}-day`].filter(Boolean);
  return parts.length ? parts.join(' + ') : `${base} only (no filter)`;
};

const FILTER_KEYS = ['regime', 'trend', 'adx', 'volume', 'bankMarket', 'underlying'] as const;
/** Every on/off combination of the filters, fewest filters first. */
const bits = (m: number) => FILTER_KEYS.filter((_, k) => m & (1 << k)).length;
export const FILTER_COMBOS: Filters[] = Array.from({ length: 1 << FILTER_KEYS.length }, (_, m) => m)
  .sort((a, b) => bits(a) - bits(b) || a - b)
  .map((m) => Object.fromEntries(FILTER_KEYS.map((key, k) => [key, !!(m & (1 << k))])) as unknown as Filters);

export const sameFilters = (a: Filters, b: Filters) => FILTER_KEYS.every((k) => a[k] === b[k]);
export const anyFilter = (f: Filters) => FILTER_KEYS.some((k) => f[k]);

/** Which symbols are banking ETFs; with none given the banking filter applies to no symbol and the underlying filter to every symbol. */
export type IsBanking = (symbol: string) => boolean;

export const passes = (s: Sig, f: Filters, volMin = VOL_MIN, isBanking?: IsBanking) =>
  (!f.regime || s.regimeOk === true) && (!f.trend || s.trendOk === true) && (!f.adx || (s.adx != null && s.adx > ADX_MIN)) && (!f.volume || (s.relVol != null && s.relVol >= volMin)) &&
  (!f.bankMarket || !isBanking?.(s.symbol) || s.marketShortOk === true) &&
  (!f.underlying || !!isBanking?.(s.symbol) || s.underlyingOk === true);

export const applyFilters = (sigs: Sig[], f: Filters, volMin = VOL_MIN, isBanking?: IsBanking) => sigs.filter((s) => passes(s, f, volMin, isBanking));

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

/** Simple moving average of the NAV, i.e. of the ETF's underlying index or asset without the exchange premium or discount. */
export function navSma(rows: HRow[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(rows.length).fill(null);
  let sum = 0;
  let bad = 0;
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i].nav;
    if (Number.isFinite(x)) sum += x;
    else bad++;
    if (i >= period) {
      const y = rows[i - period].nav;
      if (Number.isFinite(y)) sum -= y;
      else bad--;
    }
    if (i >= period - 1 && bad === 0) out[i] = sum / period;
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

/** The reference entry (EMA 9/26 cross + RSI 14 above 50); `ctx` is not used. */
export const defaultEngine: SignalEngine = (rows) => runStRsiFlip(rows);

/** What an engine may also read: the ETF's symbol and every loaded ETF (e.g. the NIFTYBEES benchmark). */
export interface EngineContext {
  symbol: string;
  all: SymbolData[];
}
/** A signal engine: one ETF's daily rows in, its signal dates out (e.g. `runStRsiFlip`, `runMtfVolRsi`). */
export type SignalEngine = (rows: HRow[], ctx?: EngineContext) => { signals: { date: string }[] };

/** Every signal of every ★ ETF, oldest first, tagged with the three filter readings. `all` is the full ETF set so the benchmark is available even when it is excluded from trading. */
export function collectSignals(data: SymbolData[], all: SymbolData[] = data, engine: SignalEngine = defaultEngine, pair: EmaPair = DEFAULT_PAIR): Sig[] {
  const out: Sig[] = [];
  const mRows = all.find((d) => d.symbol === MARKET)?.rows ?? [];
  const mSma = sma(mRows, TREND_DAYS);
  const mShort = sma(mRows, MARKET_SHORT_DAYS);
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
    const navAvg = navSma(rows, UNDERLYING_DAYS);
    for (const sg of engine(rows, { symbol, all }).signals) {
      const i = at.get(sg.date);
      if (i == null) continue;
      const m = mAt(sg.date);
      out.push({
        symbol, date: sg.date, rows, i, fast, slow, pair,
        regimeOk: m >= 0 && mSma[m] != null ? mRows[m].c > mSma[m]! : null,
        marketShortOk: m >= 0 && mShort[m] != null ? mRows[m].c > mShort[m]! : null,
        trendOk: own[i] != null ? rows[i].c > own[i]! : null,
        underlyingOk: navAvg[i] != null && Number.isFinite(rows[i].nav) ? rows[i].nav > navAvg[i]! : null,
        adx: dmi[i],
        relVol: relVolume(rows, i),
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : a.date.localeCompare(b.date)));
}

/** Slot sizing (the rule for every strategy): the starting pool is split into this many equal slots by default (20% each). */
export const DEFAULT_SLOTS = 5;
/** Slot counts the pickers offer: 50% (2 trades) down to 10% (10 trades). */
export const SLOT_CHOICES = [2, 3, 4, 5, 10] as const;
/** A slot's share of the starting pool as text, e.g. 20% or 33.3%. */
export const slotPct = (n: number) => `${Number((100 / n).toFixed(1))}%`;

export function exitCondition(kind: Outcome, target: number, exitPrice?: number, pair: EmaPair = DEFAULT_PAIR): string {
  switch (kind) {
    case 'target': return `Daily high reached +${target}% above the buy close ${exitPrice == null ? '' : ` (sell at ${exitPrice.toFixed(2)})`}`;
    case 'stop': return `Daily low fell to −${STOP * 100}% below the buy close ${exitPrice == null ? '' : ` (stop at ${exitPrice.toFixed(2)})`}`;
    case 'time': return `+${target}% not hit within ${TIME_DAYS} trading days — sold at day-${TIME_DAYS} close`;
    case 'ema': return `EMA ${pair.fast} closed below EMA ${pair.slow} — sold at that close`;
    case 'open': return `Still open: +${target}% not reached (no other exit rule applies)`;
    default: return 'Every slot is in an open trade';
  }
}

/** Class slots (Smart page): each class owns its own number of the pool's equal slots, and a signal can only use a free slot
 * of its own class. The slot size is the starting pool ÷ all the classes' slots together. */
export interface ClassSizing {
  classOf: (symbol: string) => number;
  slots: Record<number, number>;
}

/** Portfolio pick rules applied on each signal day before sizing. Signals passed over are logged as skipped with the reason. */
export interface DayPick {
  /** Most buys on one day; the best-ranked signals are bought first. */
  perDay?: number;
  /** Category of a symbol: a signal is passed over while a trade in the same category is open (or was bought earlier that day). */
  groupOf?: (symbol: string) => string;
  /** Lower first: the order the day's signals are considered in. */
  rank?: (s: Sig) => number;
}

/**
 * Slot sizing: the starting pool is split into `slots` equal slots (with `classes`, the classes' own slot counts together).
 * A trade takes one free slot's whole money and its sale goes back to that same slot (profit included), which is then free for
 * the next trade. So at most `slots` trades are open at once, and a signal that comes while every slot is in a trade is skipped.
 */
export function simulate(sigs: Sig[], rule: RuleId | ExitFn, capital: number, target: number, slots = DEFAULT_SLOTS, classes?: ClassSizing, pick?: DayPick): SimResult {
  const planned = sigs.map((s) => ({ s, x: exitFor(rule, s, target) })).filter((p) => !(rule === 'holdExcl' && !p.x));
  let cash = capital;
  const open: { exitDate: string | null; invested: number; sell: number; group?: string; slot?: number }[] = [];
  // Each slot's class (Smart page) or none; slot money starts as an equal part of the pool.
  const slotClass: (number | null)[] = classes
    ? Object.entries(classes.slots).flatMap(([c, m]) => Array.from({ length: Math.max(0, Math.floor(m)) }, () => Number(c)))
    : Array.from({ length: Math.max(1, Math.floor(slots)) }, () => null);
  const k = slotClass.length;
  const slotCash: number[] = slotClass.map(() => (k ? Math.floor((capital / k) * 100) / 100 : 0));
  const trades: Trade[] = [];
  let n = 0;
  const ifTaken = (s: Sig, x: Exit | null, poolBefore: number): IfTaken => {
    const invested = k ? poolBefore / k : 0;
    const price = s.rows[s.i].c;
    if (!x) return { invested, outcome: 'open', condition: exitCondition('open', target) };
    const sellValue = (invested * x.price) / price;
    return { invested, outcome: x.kind, exitDate: s.rows[x.j].d, days: x.j - s.i, exitPrice: x.price, retPct: (x.price / price - 1) * 100, sellValue, pnl: sellValue - invested, condition: exitCondition(x.kind, target, x.price, s.pair) };
  };
  const settle = (upTo: string) => {
    for (const o of open.filter((q) => q.exitDate && q.exitDate <= upTo)) {
      cash += o.sell;
      if (o.slot != null) slotCash[o.slot] += o.sell;
      open.splice(open.indexOf(o), 1);
    }
  };
  // Each day's signals take free slots in order (after the pick rules, if any).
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
          trades.push({ date: p.s.date, symbol: p.s.symbol, price: p.s.rows[p.s.i].c, poolBefore, n: 0, invested: 0, outcome: 'skipped', condition: why, ifTaken: ifTaken(p.s, p.x, poolBefore) });
          continue;
        }
        if (grp) held.add(grp);
        kept.push(p);
      }
      day = kept;
      if (!day.length) continue;
    }
    const busy = new Set(open.map((o) => o.slot));
    for (const { s, x } of day) {
      const cls = classes ? classes.classOf(s.symbol) : null;
      const mine = slotClass.filter((c) => c === cls).length;
      const slot = slotClass.findIndex((c, j) => c === cls && !busy.has(j) && slotCash[j] >= 1);
      const price = s.rows[s.i].c;
      const base = { date: s.date, symbol: s.symbol, price, poolBefore };
      if (slot < 0) {
        const why = classes ? (mine ? `All ${mine} of its class's slots are in open trades` : 'Its class has no slots') : `All ${k} slots are in open trades`;
        trades.push({ ...base, n: 0, invested: 0, outcome: 'skipped', condition: why, ifTaken: ifTaken(s, x, poolBefore) });
        continue;
      }
      const each = slotCash[slot];
      cash -= each;
      n++;
      const at = slot;
      slotCash[slot] = 0;
      busy.add(slot);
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

/** The ETFs excluded by default (a hand-picked, hindsight choice that can be switched back on). */
export const DEFAULT_EXCLUDED = ['ALPHAETF', 'AUTOBEES', 'BANKBEES', 'FMCGIETF', 'GOLDBEES', 'ITBEES', 'MAKEINDIA', 'MID150BEES', 'MOMOMENTUM', 'NV20BEES', 'PSUBNKBEES', 'SBIGOLD', 'SENSEXIETF', 'SILVERBEES'];

/** The ETFs dropped by the "High-performer ETFs" chip (a hand-picked list chosen by the user). */
export const HIGH_PERFORMER_EXCLUDED = ['FMCGIETF', 'GOLDBEES', 'MID150BEES', 'NV20BEES', 'SBIGOLD', 'SENSEXIETF', 'SILVERBEES'];

/** True when the excluded set is exactly the given list. */
export function isExactlyExcluded(excluded: ReadonlySet<string>, list: readonly string[]): boolean {
  return excluded.size === list.length && list.every((s) => excluded.has(s));
}

/** True when the excluded set is exactly the default list. */
export function isDefaultExcluded(excluded: ReadonlySet<string>): boolean {
  return isExactlyExcluded(excluded, DEFAULT_EXCLUDED);
}
