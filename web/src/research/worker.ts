// Runs research grids off the main thread so the page stays responsive. Indicators are cached per ETF across runs.
import type { HRow } from '../etf/analysis/history';
import { Ctx } from './indicators';
import { score, type Score } from './score';
import { marketOf, type Env, type Variant } from './variant';

export type ToWorker =
  | { type: 'data'; data: { symbol: string; rows: HRow[] }[] }
  | { type: 'run'; id: number; variants: Variant[]; excluded: string[] }
  | { type: 'cancel'; id: number };
export type FromWorker = { type: 'progress'; id: number; done: number; total: number } | { type: 'result'; id: number; scores: Score[] } | { type: 'error'; id: number; message: string };

let ctxs: Ctx[] = [];
let env: Env = { market: null };
const queue: Extract<ToWorker, { type: 'run' }>[] = [];
const cancelled = new Set<number>();
let busy = false;
const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
const tick = () => new Promise((r) => setTimeout(r, 0));

async function drain() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift()!;
    if (cancelled.delete(job.id)) continue;
    try {
      const traded = ctxs.filter((c) => !job.excluded.includes(c.symbol));
      const scores: Score[] = [];
      for (let k = 0; k < job.variants.length; k++) {
        scores.push(score(traded, job.variants[k], env));
        if (k % 8 === 7) {
          post({ type: 'progress', id: job.id, done: k + 1, total: job.variants.length });
          await tick(); // lets a cancel message in
          if (cancelled.has(job.id)) break;
        }
      }
      if (cancelled.delete(job.id)) continue;
      post({ type: 'result', id: job.id, scores });
    } catch (e) {
      post({ type: 'error', id: job.id, message: e instanceof Error ? e.message : String(e) });
    }
  }
  busy = false;
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'data') {
    ctxs = m.data.map((d) => new Ctx(d.symbol, d.rows));
    env = marketOf(ctxs);
  } else if (m.type === 'cancel') cancelled.add(m.id);
  else {
    queue.push(m);
    void drain();
  }
};
