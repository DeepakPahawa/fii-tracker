// Volume Oscillator (VO) and the market's reaction when it moves beyond a limit.
// VO = (EMA(volume, 5) − EMA(volume, 10)) ÷ EMA(volume, 10) × 100 (TradingView's default short 5 / long 10, percent form).
// A high VO means today's volume burst is well above the recent norm; a deeply negative VO means volume has dried up.
import { useSyncExternalStore } from 'react';
import type { HRow } from '../analysis/history';

export const VO_FAST = 5;
export const VO_SLOW = 10;
export const VO_LIMITS = [10, 20, 30, 50] as const;
export const VO_DEFAULT_LIMIT = 20;
/** Trading days after the breach at which the reaction is measured. */
export const VO_HORIZONS = [1, 5, 10, 20] as const;

const cache = new WeakMap<HRow[], (number | null)[]>();

/**
 * VO for every bar; null during the warm-up and on days with no volume. ETF files carry zero volume on days the
 * exchange printed none, so a zero is treated as missing: the averages carry over and that day has no reading.
 */
export function volumeOscillator(rows: HRow[]): (number | null)[] {
  const hit = cache.get(rows);
  if (hit) return hit;
  const out: (number | null)[] = new Array(rows.length).fill(null);
  const kf = 2 / (VO_FAST + 1);
  const ks = 2 / (VO_SLOW + 1);
  let f: number | null = null;
  let s: number | null = null;
  const seed: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i].v;
    if (!(v > 0)) continue;
    if (s == null) {
      // Seed both averages with the SMA of the first VO_SLOW volume days (fast seeded from the last VO_FAST of them).
      seed.push(v);
      if (seed.length < VO_SLOW) continue;
      s = seed.reduce((a, b) => a + b, 0) / VO_SLOW;
      f = seed.slice(-VO_FAST).reduce((a, b) => a + b, 0) / VO_FAST;
    } else {
      f = v * kf + f! * (1 - kf);
      s = v * ks + s * (1 - ks);
    }
    out[i] = s > 0 ? ((f! - s) / s) * 100 : null;
  }
  cache.set(rows, out);
  return out;
}

/** VO on bar `i` of `rows`. */
export const voAt = (rows: HRow[], i: number): number | null => (i >= 0 && i < rows.length ? volumeOscillator(rows)[i] : null);

export type VoZone = 'high' | 'normal' | 'low';
export const voZone = (vo: number | null, limit: number): VoZone | null => (vo == null ? null : vo > limit ? 'high' : vo < -limit ? 'low' : 'normal');

export interface VoEvent {
  date: string;
  i: number;
  vo: number;
  close: number;
  /** Close-to-close move on the breach day, %. */
  day: number;
  /** Forward close-to-close return at each horizon, % (NaN past the end of the data). */
  fwd: Record<number, number>;
  /** Highest high / lowest low over the next 10 days vs the breach close, %. */
  maxUp: number;
  maxDown: number;
}

export interface ReactionStat {
  n: number;
  /** Average forward return per horizon, %. */
  avg: Record<number, number>;
  /** Share of events with a positive forward return per horizon, %. */
  win: Record<number, number>;
  maxUp: number;
  maxDown: number;
}

export interface VoReaction {
  limit: number;
  /** VO crossed above +limit (volume surge). */
  surge: VoEvent[];
  /** VO crossed below −limit (volume dry-up). */
  dry: VoEvent[];
  stats: {
    key: string;
    label: string;
    s: ReactionStat;
  }[];
  /** Days with a VO reading so far beyond each side. */
  daysAbove: number;
  daysBelow: number;
  daysWithVo: number;
}

const WINDOW = 10;

function eventAt(rows: HRow[], i: number, vo: number): VoEvent {
  const c = rows[i].c;
  const fwd: Record<number, number> = {};
  for (const h of VO_HORIZONS) fwd[h] = i + h < rows.length ? (rows[i + h].c / c - 1) * 100 : NaN;
  let up = -Infinity;
  let dn = Infinity;
  for (let j = i + 1; j <= Math.min(rows.length - 1, i + WINDOW); j++) {
    up = Math.max(up, rows[j].h);
    dn = Math.min(dn, rows[j].l);
  }
  return {
    date: rows[i].d,
    i,
    vo,
    close: c,
    day: i > 0 ? (c / rows[i - 1].c - 1) * 100 : NaN,
    fwd,
    maxUp: Number.isFinite(up) ? (up / c - 1) * 100 : NaN,
    maxDown: Number.isFinite(dn) ? (dn / c - 1) * 100 : NaN,
  };
}

function statOf(ev: VoEvent[]): ReactionStat {
  const avg: Record<number, number> = {};
  const win: Record<number, number> = {};
  for (const h of VO_HORIZONS) {
    const a = ev.map((e) => e.fwd[h]).filter(Number.isFinite);
    avg[h] = a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
    win[h] = a.length ? (a.filter((x) => x > 0).length / a.length) * 100 : NaN;
  }
  const mu = ev.map((e) => e.maxUp).filter(Number.isFinite);
  const md = ev.map((e) => e.maxDown).filter(Number.isFinite);
  return {
    n: ev.length,
    avg,
    win,
    maxUp: mu.length ? mu.reduce((x, y) => x + y, 0) / mu.length : NaN,
    maxDown: md.length ? md.reduce((x, y) => x + y, 0) / md.length : NaN,
  };
}

/**
 * Event study: each day VO first crosses above +limit (surge) or below −limit (dry-up), and what the price did over the
 * next 1 / 5 / 10 / 20 trading days. Surges are split by the breach day's direction, since a volume burst on a rising
 * day (accumulation) and on a falling day (distribution / capitulation) tend to read differently. "Every day" is the
 * baseline to compare against.
 */
export function voReaction(rows: HRow[], limit: number): VoReaction {
  const vo = volumeOscillator(rows);
  const surge: VoEvent[] = [];
  const dry: VoEvent[] = [];
  const every: VoEvent[] = [];
  let prev: number | null = null;
  let daysAbove = 0;
  let daysBelow = 0;
  let daysWithVo = 0;
  for (let i = 0; i < rows.length; i++) {
    const v = vo[i];
    if (v == null) continue;
    daysWithVo++;
    if (v > limit) daysAbove++;
    if (v < -limit) daysBelow++;
    const e = eventAt(rows, i, v);
    every.push(e);
    if (prev != null && prev <= limit && v > limit) surge.push(e);
    if (prev != null && prev >= -limit && v < -limit) dry.push(e);
    prev = v;
  }
  return {
    limit,
    surge,
    dry,
    daysAbove,
    daysBelow,
    daysWithVo,
    stats: [
      { key: 'all', label: 'Every day (baseline)', s: statOf(every) },
      { key: 'surge', label: `VO crosses above +${limit}%`, s: statOf(surge) },
      { key: 'surgeUp', label: '↳ on an up day', s: statOf(surge.filter((e) => e.day > 0)) },
      { key: 'surgeDn', label: '↳ on a down day', s: statOf(surge.filter((e) => e.day < 0)) },
      { key: 'dry', label: `VO crosses below −${limit}%`, s: statOf(dry) },
    ],
  };
}

export interface BucketItem {
  vo: number | null;
  /** The trade's / signal's realised return, %; null when it has none yet (still open). */
  ret: number | null;
  /** Optional yes / no outcome (e.g. target reached). */
  hit?: boolean | null;
}

export interface Bucket {
  zone: VoZone | 'none';
  label: string;
  n: number;
  withRet: number;
  avgRet: number;
  winRate: number;
  hits: number;
  hitKnown: number;
}

/** Groups strategy signals / trades by the VO reading on their entry day. */
export function voBuckets(items: BucketItem[], limit: number): Bucket[] {
  const def: [Bucket['zone'], string][] = [
    ['high', `VO above +${limit}% (volume surge)`],
    ['normal', `VO within ±${limit}%`],
    ['low', `VO below −${limit}% (volume dry-up)`],
    ['none', 'No VO reading (no volume / warm-up)'],
  ];
  return def
    .map(([zone, label]) => {
      const a = items.filter((x) => (voZone(x.vo, limit) ?? 'none') === zone);
      const r = a.map((x) => x.ret).filter((x): x is number => x != null && Number.isFinite(x));
      const h = a.filter((x) => x.hit != null);
      return {
        zone,
        label,
        n: a.length,
        withRet: r.length,
        avgRet: r.length ? r.reduce((x, y) => x + y, 0) / r.length : NaN,
        winRate: r.length ? (r.filter((x) => x > 0).length / r.length) * 100 : NaN,
        hits: h.filter((x) => x.hit).length,
        hitKnown: h.length,
      };
    })
    .filter((b) => b.n > 0);
}

// One VO limit shared by every strategy page (and remembered across visits), so the threshold reads the same everywhere.
const KEY = 'vo-limit';
const listeners = new Set<() => void>();
let current = (() => {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n > 0 ? n : VO_DEFAULT_LIMIT;
  } catch {
    return VO_DEFAULT_LIMIT;
  }
})();

export function setVoLimit(n: number) {
  current = n;
  try {
    localStorage.setItem(KEY, String(n));
  } catch {
    /* storage blocked: keep it in memory */
  }
  listeners.forEach((l) => l());
}

export function useVoLimit(): [number, (n: number) => void] {
  const v = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return [v, setVoLimit];
}
