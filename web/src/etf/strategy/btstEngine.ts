/** BTST (buy at the close, sell the next session) simulation over signals exported by scripts/btst_export.py. */

export type StrategyKey = 'A' | 'B' | 'C';
export type ExitMode = 'open' | 'bracket';

export interface BtstData {
  dates: string[];
  syms: string[];
  maxRank: number;
  /** Columns: day, exitDay, sym, rank, entry, nOpen, nHigh, nLow, nClose (a trailing column, if any, is ignored). */
  strategies: Record<StrategyKey, number[][]>;
}

export interface Params {
  strategy: StrategyKey;
  topN: number;
  capital: number;
  /** Target above entry, in %. */
  targetPct: number;
  /** Stop-loss below entry, in %. */
  slPct: number;
  mode: ExitMode;
  /** Brokerage, STT, charges and slippage for the round trip, in % of the traded value. */
  costPct: number;
  /** Equal slots the pool is split into (slot sizing): each trade takes one slot's whole money and its result stays in that slot. */
  slots: number;
  /** Weekdays (1 = Mon … 5 = Fri) on which a buy is allowed. */
  days: number[];
}

export type Reason = 'Target' | 'Stop-loss' | 'Target at open' | 'SL at open' | 'Sold at open' | 'Day close';

export interface Trade {
  buyDate: string;
  sellDate: string;
  symbol: string;
  rank: number;
  buy: number;
  target: number;
  sl: number;
  sell: number;
  reason: Reason;
  qty: number;
  invested: number;
  retPct: number; // price move, before costs
  pnl: number; // after costs
  pool: number; // pool value after this trade's day settled
}

export interface Year { year: string; trades: number; wins: number; pnl: number; start: number; end: number }

export interface Result {
  trades: Trade[];
  curve: { date: string; value: number }[];
  final: number;
  totalPct: number;
  cagr: number;
  maxDrawdown: number;
  winGross: number;
  winNet: number;
  avgRetPct: number;
  avgPnl: number;
  best: number;
  worst: number;
  years: Year[];
  yearsSpan: number;
  /** How the trades ended, by reason. */
  reasons: Record<string, number>;
}

function exitOf(mode: ExitMode, o: number, h: number, l: number, c: number, tg: number, sl: number): [number, Reason] {
  if (mode === 'open') return [o, o >= tg ? 'Target at open' : o <= sl ? 'SL at open' : 'Sold at open'];
  if (o >= tg) return [o, 'Target at open'];
  if (o <= sl) return [o, 'SL at open'];
  if (l <= sl) return [sl, 'Stop-loss']; // both touched in one day: assume the stop came first
  if (h >= tg) return [tg, 'Target'];
  return [c, 'Day close'];
}

export function simulate(d: BtstData, p: Params): Result {
  const dow = d.dates.map((x) => new Date(`${x}T00:00:00Z`).getUTCDay());
  const rows = d.strategies[p.strategy].filter((r) => r[3] <= p.topN && p.days.includes(dow[r[0]]));
  const byDay = new Map<number, number[][]>();
  for (const r of rows) {
    const a = byDay.get(r[0]);
    if (a) a.push(r); else byDay.set(r[0], [r]);
  }
  const cost = p.costPct / 100;
  // Slot sizing: the pool starts as equal slots; each day the best-ranked signals take one slot each, and a trade's
  // profit or loss stays in its slot. Every BTST trade has sold before the next day's buy, so all slots are free each day.
  const k = Math.max(1, Math.floor(p.slots));
  const slotCash = Array.from({ length: k }, () => p.capital / k);
  let pool = p.capital;
  let peak = pool;
  let maxDd = 0;
  const trades: Trade[] = [];
  const curve: { date: string; value: number }[] = [{ date: d.dates[Math.min(...rows.map((r) => r[0]), d.dates.length - 1)] ?? '', value: pool }];
  const reasons: Record<string, number> = {};
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const sigs = [...byDay.get(day)!].sort((a, b) => a[3] - b[3]).slice(0, k);
    let dayPnl = 0;
    const dayTrades: Trade[] = [];
    let lastExit = day;
    for (const [slot, [, ex, si, rk, entry, o, h, l, c]] of sigs.entries()) {
      const each = slotCash[slot];
      const tg = entry * (1 + p.targetPct / 100);
      const sl = entry * (1 - p.slPct / 100);
      const qty = Math.floor(each / entry);
      if (qty < 1) continue;
      const [sell, reason] = exitOf(p.mode, o, h, l, c, tg, sl);
      const invested = qty * entry;
      const pnl = qty * (sell - entry) - cost * invested;
      dayPnl += pnl;
      slotCash[slot] += pnl;
      lastExit = Math.max(lastExit, ex);
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      dayTrades.push({ buyDate: d.dates[day], sellDate: d.dates[ex], symbol: d.syms[si], rank: rk, buy: entry, target: tg, sl, sell, reason, qty, invested, retPct: (sell / entry - 1) * 100, pnl, pool: 0 });
    }
    pool += dayPnl;
    peak = Math.max(peak, pool);
    maxDd = Math.min(maxDd, pool / peak - 1);
    for (const t of dayTrades) t.pool = pool;
    trades.push(...dayTrades);
    curve.push({ date: d.dates[lastExit], value: pool });
  }
  const first = trades[0]?.buyDate;
  const last = trades[trades.length - 1]?.sellDate;
  const yearsSpan = first && last ? (Date.parse(last) - Date.parse(first)) / (365.25 * 864e5) : 0;
  const wins = trades.filter((t) => t.retPct > 0).length;
  const winsNet = trades.filter((t) => t.pnl > 0).length;
  const yrs = new Map<string, Year>();
  for (const t of trades) {
    const y = t.sellDate.slice(0, 4);
    const r = yrs.get(y) ?? { year: y, trades: 0, wins: 0, pnl: 0, start: 0, end: 0 };
    r.trades++; r.pnl += t.pnl; if (t.pnl > 0) r.wins++; r.end = t.pool;
    yrs.set(y, r);
  }
  const yl = [...yrs.values()].sort((a, b) => a.year.localeCompare(b.year));
  yl.forEach((y, i) => { y.start = i ? yl[i - 1].end : p.capital; });
  const n = trades.length || 1;
  return {
    trades, curve, final: pool,
    totalPct: (pool / p.capital - 1) * 100,
    cagr: yearsSpan > 0 && pool > 0 ? (Math.pow(pool / p.capital, 1 / yearsSpan) - 1) * 100 : 0,
    maxDrawdown: maxDd * 100,
    winGross: (wins / n) * 100, winNet: (winsNet / n) * 100,
    avgRetPct: trades.reduce((s, t) => s + t.retPct, 0) / n,
    avgPnl: trades.reduce((s, t) => s + t.pnl, 0) / n,
    best: Math.max(0, ...trades.map((t) => t.retPct)), worst: Math.min(0, ...trades.map((t) => t.retPct)),
    years: yl, yearsSpan, reasons,
  };
}

export const STRATEGIES: { key: StrategyKey; name: string; rule: string }[] = [
  { key: 'A', name: 'A · Breakout thrust', rule: 'Closes above its 20-day high, is up more than 3% on the day, and sits above its 200-day average.' },
  { key: 'B', name: 'B · Volume thrust', rule: 'Volume is more than 2× its 20-day average, the stock is up more than 3% on the day, and sits above its 200-day average.' },
  { key: 'C', name: 'C · 52-week-high thrust', rule: 'Closes within 2% of its 52-week high, is up more than 3% on the day, on volume above 1.5× its 20-day average.' },
];
