// The variant grid of each research stage. Each stage starts from one variant of the stage before.
import { TARGETS } from '../etf/strategy/stRsiFlip';
import type { Score } from './score';
import { EXITS, FILTERS, type FilterId, type Variant } from './variant';

export const FASTS = [5, 8, 9, 10, 12, 13, 15, 20];
export const SLOWS = [21, 26, 30, 34, 40, 50, 55, 100, 200];
/** The slow EMA must be at least this many times the fast one, so the pair measures two different speeds. */
export const SLOW_RATIO = 1.5;
export const RSI_LENS = [9, 14, 21];
export const RSI_D = [null, 40, 45, 50, 55, 60, 65];
export const RSI_HTF = [null, 40, 50, 60];
/** How many of the best single filters are combined into pairs and into triples. */
export const PAIR_TOP = 8;
export const TRIPLE_TOP = 6;
/** How many of each stage's best rows the leaderboard combines. */
export const COMBO_TOP = 3;

export function emaGrid(base: Variant): Variant[] {
  return FASTS.flatMap((fast) => SLOWS.filter((slow) => slow >= fast * SLOW_RATIO).map((slow) => ({ ...base, fast, slow })));
}

export function rsiGrid(base: Variant): Variant[] {
  const out: Variant[] = [];
  for (const rsiLen of RSI_LENS) for (const rsiD of RSI_D) for (const rsiW of RSI_HTF) for (const rsiM of RSI_HTF) for (const rsiUp of [false, true]) out.push({ ...base, rsiLen, rsiD, rsiW, rsiM, rsiUp });
  return out;
}

/** The starting point with no filter, then each filter on its own. */
export function singleFilters(base: Variant): Variant[] {
  return [{ ...base, filters: [] }, ...FILTERS.map((f) => ({ ...base, filters: [f.id] as FilterId[] }))];
}

/** Filters that test the same thing at different strengths, or the opposite thing, are never combined. */
const CLASH: FilterId[][] = [['atr1', 'atr2', 'atr3'], ['hi5', 'hi10'], ['wUp', 'wTurn']];
const clash = (ids: FilterId[]) => CLASH.some((g) => ids.filter((id) => g.includes(id)).length > 1);

/** Pairs of the best `PAIR_TOP` single filters and triples of the best `TRIPLE_TOP`; `best` is the singles, best first. */
export function filterCombos(base: Variant, best: Score[]): Variant[] {
  const ids = best.filter((s) => s.v.filters.length === 1).map((s) => s.v.filters[0]);
  const out: Variant[] = [];
  const a = ids.slice(0, PAIR_TOP);
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (!clash([a[i], a[j]])) out.push({ ...base, filters: [a[i], a[j]] });
  const b = ids.slice(0, TRIPLE_TOP);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) for (let k = j + 1; k < b.length; k++) if (!clash([b[i], b[j], b[k]])) out.push({ ...base, filters: [b[i], b[j], b[k]] });
  return out;
}

/** Every exit at every target (+5% down to +1%); exits with no target appear once. */
export function exitGrid(base: Variant): Variant[] {
  return EXITS.flatMap((x): Variant[] => (!x.usesTarget ? [{ ...base, exit: x.id, target: base.target }] : TARGETS.map((target) => ({ ...base, exit: x.id, target }))));
}

/** The best `COMBO_TOP` EMA pairs × RSI settings × filter sets × exits from the stages. */
export function combos(ema: Score[], rsi: Score[], filters: Score[], exits: Score[]): Variant[] {
  const out: Variant[] = [];
  for (const e of ema.slice(0, COMBO_TOP))
    for (const r of rsi.slice(0, COMBO_TOP))
      for (const f of filters.slice(0, COMBO_TOP))
        for (const x of exits.slice(0, COMBO_TOP))
          out.push({ fast: e.v.fast, slow: e.v.slow, rsiLen: r.v.rsiLen, rsiD: r.v.rsiD, rsiW: r.v.rsiW, rsiM: r.v.rsiM, rsiUp: r.v.rsiUp, filters: f.v.filters, exit: x.v.exit, target: x.v.target });
  return out;
}
