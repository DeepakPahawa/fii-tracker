// Pool simulation: every EMA 9/26 + RSI signal of the ★ ETFs becomes a trade sized as a fixed slice of the
// current pool. Proceeds go back into the pool, so later trades compound. Exit rules are interchangeable.
import type { HRow } from '../analysis/history';
import { ema, runStRsiFlip } from './stRsiFlip';

export type RuleId = 'hold' | 'holdExcl' | 'time15' | 'sl2' | 'ema' | 'targetEma';

export const rulesFor = (t: number): { id: RuleId; label: string; desc: string }[] => [
  { id: 'hold', label: `+${t}% target, hold until hit`, desc: `Sell the day the daily high reaches +${t}%. A trade that never gets there stays open at cost.` },
  { id: 'holdExcl', label: `+${t}% target, hold until hit — skip the never-hit trades`, desc: `Same, but the signals that never reached +${t}% are dropped as if never taken. Needs hindsight, so it cannot be followed in real time.` },
  { id: 'time15', label: `+${t}% target or sell at day 15`, desc: `Sell at +${t}%; otherwise sell at the close of trading day 15 whatever the loss.` },
  { id: 'sl2', label: `+${t}% target or −2% stop-loss`, desc: `Sell at +${t}% or at −2%, whichever the daily high / low reaches first. If both fall on one day the stop counts first.` },
  { id: 'ema', label: 'Sell when EMA 9 < EMA 26 (no target)', desc: 'Sell at the close of the first day EMA 9 closes below EMA 26. The target does not apply.' },
  { id: 'targetEma', label: `+${t}% target or EMA 9 < EMA 26`, desc: `Sell at +${t}%, or at the close of the first day EMA 9 closes below EMA 26, whichever comes first.` },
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

export interface SimResult {
  trades: Trade[];
  years: YearRow[];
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

interface Sig {
  symbol: string;
  date: string;
  rows: HRow[];
  i: number;
  fast: (number | null)[];
  slow: (number | null)[];
}

export const STOP = 0.02;
export const TIME_DAYS = 15;

interface Exit {
  j: number;
  price: number;
  kind: Exclude<Outcome, 'open' | 'skipped'>;
}

function exitFor(rule: RuleId, s: Sig, target: number): Exit | null {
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

/** Every signal of every ★ ETF, oldest first. */
export function collectSignals(data: SymbolData[]): Sig[] {
  const out: Sig[] = [];
  for (const { symbol, rows } of data) {
    const at = new Map(rows.map((r, i) => [r.d, i]));
    const fast = ema(rows, 9);
    const slow = ema(rows, 26);
    for (const sg of runStRsiFlip(rows).signals) {
      const i = at.get(sg.date);
      if (i != null) out.push({ symbol, date: sg.date, rows, i, fast, slow });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : a.date.localeCompare(b.date)));
}

/** Largest share of the free cash one signal may take when it is the only signal that day. */
export const SOLO_MAX = 0.5;

export function exitCondition(kind: Outcome, target: number, exitPrice?: number): string {
  switch (kind) {
    case 'target': return `Daily high reached +${target}% above the buy close ${exitPrice == null ? '' : ` (sell at ${exitPrice.toFixed(2)})`}`;
    case 'stop': return `Daily low fell to −${STOP * 100}% below the buy close ${exitPrice == null ? '' : ` (stop at ${exitPrice.toFixed(2)})`}`;
    case 'time': return `+${target}% not hit within ${TIME_DAYS} trading days — sold at day-${TIME_DAYS} close`;
    case 'ema': return 'EMA 9 closed below EMA 26 — sold at that close';
    case 'open': return `Still open: +${target}% not reached (no other exit rule applies)`;
    default: return 'No free cash on the signal day';
  }
}

export function simulate(sigs: Sig[], rule: RuleId, capital: number, target: number): SimResult {
  const planned = sigs.map((s) => ({ s, x: exitFor(rule, s, target) })).filter((p) => !(rule === 'holdExcl' && !p.x));
  let cash = capital;
  const open: { exitDate: string | null; invested: number; sell: number }[] = [];
  const trades: Trade[] = [];
  let n = 0;
  const settle = (upTo: string) => {
    for (const o of open.filter((q) => q.exitDate && q.exitDate <= upTo)) {
      cash += o.sell;
      open.splice(open.indexOf(o), 1);
    }
  };
  // All free cash goes into the day's signals, split equally; a lone signal takes at most half of it.
  for (let g = 0; g < planned.length; ) {
    let h = g;
    while (h < planned.length && planned[h].s.date === planned[g].s.date) h++;
    const day = planned.slice(g, h);
    g = h;
    settle(day[0].s.date);
    const poolBefore = cash + open.reduce((a, o) => a + o.invested, 0);
    const each = cash >= 1 ? Math.round(cash * Math.min(1 / day.length, SOLO_MAX) * 100) / 100 : 0;
    for (const { s, x } of day) {
      const price = s.rows[s.i].c;
      const base = { date: s.date, symbol: s.symbol, price, poolBefore };
      if (!each) {
        trades.push({ ...base, n: 0, invested: 0, outcome: 'skipped', condition: exitCondition('skipped', target) });
        continue;
      }
      cash -= each;
      n++;
      if (x) {
        const sell = (each * x.price) / price;
        const exitDate = s.rows[x.j].d;
        open.push({ exitDate, invested: each, sell });
        trades.push({ ...base, n, invested: each, outcome: x.kind, exitDate, days: x.j - s.i, exitPrice: x.price, retPct: (x.price / price - 1) * 100, sellValue: sell, pnl: sell - each, condition: exitCondition(x.kind, target, x.price) });
      } else {
        open.push({ exitDate: null, invested: each, sell: each });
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
