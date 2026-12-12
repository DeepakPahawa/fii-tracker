// Main-thread side of the research worker: send the loaded data once, then run variant grids and get their scores.
import type { HRow } from '../etf/analysis/history';
import type { Score } from './score';
import type { Variant } from './variant';
import type { FromWorker, ToWorker } from './worker';

type Pending = { resolve: (s: Score[] | null) => void; reject: (e: Error) => void; progress?: (done: number, total: number) => void };

export class Runner {
  private w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private next = 1;
  private pending = new Map<number, Pending>();

  constructor(data: { symbol: string; rows: HRow[] }[]) {
    this.send({ type: 'data', data });
    this.w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      const p = this.pending.get(m.id);
      if (!p) return;
      if (m.type === 'progress') p.progress?.(m.done, m.total);
      else {
        this.pending.delete(m.id);
        if (m.type === 'result') p.resolve(m.scores);
        else p.reject(new Error(m.message));
      }
    };
  }

  private send(m: ToWorker) {
    this.w.postMessage(m);
  }

  /** Scores for `variants`; resolves null when cancelled. Returns the job id for `cancel`. */
  run(variants: Variant[], excluded: string[], progress?: Pending['progress']): { id: number; done: Promise<Score[] | null> } {
    const id = this.next++;
    const done = new Promise<Score[] | null>((resolve, reject) => this.pending.set(id, { resolve, reject, progress }));
    this.send({ type: 'run', id, variants, excluded });
    return { id, done };
  }

  cancel(id: number) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    this.send({ type: 'cancel', id });
    p.resolve(null);
  }

  close() {
    this.w.terminate();
  }
}
