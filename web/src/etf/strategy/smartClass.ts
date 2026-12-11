// Smart classes: each ★ ETF is graded by the slowest of its EMA 9/26 + RSI signals to reach the top target (+5%).
// A fast ETF (First Class) frees its money quickly, so it can take a bigger share of the pool.
import type { SymbolData } from './poolEngine';
import { runStRsiFlip, TARGETS, type FlipSignal, type Target } from './stRsiFlip';

export type SmartClass = 1 | 2 | 3;

/** The target the classes are measured on: the highest one (+5%). */
export const CLASS_TARGET: Target = Math.max(...TARGETS) as Target;

/** Upper bound (trading days, inclusive) of max days to CLASS_TARGET for First and Second Class. */
export const CLASS_LIMITS = [100, 200] as const;

export const CLASSES: { id: SmartClass; name: string; range: string }[] = [
  { id: 1, name: 'First Class', range: `max ≤ ${CLASS_LIMITS[0]} days` },
  { id: 2, name: 'Second Class', range: `max ${CLASS_LIMITS[0] + 1}–${CLASS_LIMITS[1]} days` },
  { id: 3, name: 'Third Class', range: `max ${CLASS_LIMITS[1] + 1}+ days` },
];

/** Default share of the free cash each class takes on a day it has a signal: 75 / 50 / 25 %. */
export const DEFAULT_SHARES: Record<SmartClass, number> = { 1: 75, 2: 50, 3: 25 };

export const className = (c: SmartClass) => CLASSES[c - 1].name;

/** An ETF that never reached the target has no max, and goes to Third Class. */
export const classForMax = (max: number | null): SmartClass => (max == null ? 3 : max <= CLASS_LIMITS[0] ? 1 : max <= CLASS_LIMITS[1] ? 2 : 3);

export interface SmartGrade {
  cls: SmartClass;
  /** Slowest trading days to CLASS_TARGET over the signals that reached it; null when none did. */
  max: number | null;
  signals: number;
  hits: number;
}

export function gradeSignals(sigs: FlipSignal[]): SmartGrade {
  const d = sigs.map((s) => s.reach[CLASS_TARGET]?.tradingDays).filter((v): v is number => v != null);
  const max = d.length ? Math.max(...d) : null;
  return { cls: classForMax(max), max, signals: sigs.length, hits: d.length };
}

/** Grade every ETF from its full history. */
export function classify(data: SymbolData[]): Map<string, SmartGrade> {
  return new Map(data.map((x) => [x.symbol, gradeSignals(runStRsiFlip(x.rows).signals)]));
}
