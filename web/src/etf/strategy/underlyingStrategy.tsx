// ★ Starred ETFs · EMA cross + underlying 50-day: the reference EMA 9/26 + RSI 14 > 50 signal, kept only while what the
// ETF tracks is above its 50-day SMA on the signal day. Banking ETFs are measured on the market (NIFTYBEES close), every
// other ETF on its own end-of-day NAV, which follows its index or metal price without the exchange premium or discount.
// The average length is an input; every count on the page is worked out from the loaded data.
import { useMemo } from 'react';
import type { HRow } from '../analysis/history';
import { pct } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { MARKET, MARKET_SHORT_DAYS, UNDERLYING_DAYS, navSma, sma, type EngineContext, type SymbolData } from './poolEngine';
import { EMA_FAST, EMA_SLOW, RSI_MIN, runStRsiFlip, type FlipSignal } from './stRsiFlip';
import { isBankingSector, useSectors } from './sector';

export interface UnderlyingSignal extends FlipSignal {
  /** What the condition was read on: the market for banking ETFs, the ETF's own NAV for the rest. */
  basis: 'market' | 'nav';
  /** That value against its 50-day SMA on the signal day, in %. */
  gap: number;
}

/** Index of the last row on or before `date`, or −1. */
function rowAt(rows: HRow[], date: string): number {
  let lo = 0;
  let hi = rows.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].d <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** The signal engine for one ETF, given whether it is a banking ETF. With no market rows a banking signal never passes. */
export function underlyingEngine(rows: HRow[], banking: boolean, all: SymbolData[]): { signals: UnderlyingSignal[]; all: number } {
  const base = runStRsiFlip(rows).signals;
  const at = new Map(rows.map((r, i) => [r.d, i]));
  const signals: UnderlyingSignal[] = [];
  if (banking) {
    const m = all.find((d) => d.symbol === MARKET)?.rows ?? [];
    const avg = sma(m, MARKET_SHORT_DAYS);
    for (const sg of base) {
      const k = rowAt(m, sg.date);
      const a = k >= 0 ? avg[k] : null;
      if (a != null && m[k].c > a) signals.push({ ...sg, basis: 'market', gap: (m[k].c / a - 1) * 100 });
    }
  } else {
    const avg = navSma(rows, UNDERLYING_DAYS);
    for (const sg of base) {
      const i = at.get(sg.date)!;
      const a = avg[i];
      const nav = rows[i].nav;
      if (a != null && Number.isFinite(nav) && nav > a) signals.push({ ...sg, basis: 'nav', gap: (nav / a - 1) * 100 });
    }
  }
  return { signals, all: base.length };
}

/** ★ Starred ETFs · EMA cross + underlying above its 50-day SMA. */
export default function StarredUnderlying() {
  const sectors = useSectors();
  const isBanking = useMemo(() => (sym: string) => isBankingSector(sectors?.get(sym)?.sector), [sectors]);

  const strategy = useMemo<GroupStrategy<UnderlyingSignal>>(() => {
    // No signal until the sector list has loaded, since which value is read depends on it.
    const run = (rows: HRow[], ctx?: EngineContext) => (ctx && sectors ? underlyingEngine(rows, isBanking(ctx.symbol), ctx.all) : { signals: [] as UnderlyingSignal[] });
    const name = `EMA ${EMA_FAST}/${EMA_SLOW} + RSI + underlying ${UNDERLYING_DAYS}-day`;
    return {
      name: `EMA ${EMA_FAST}/${EMA_SLOW} Cross + underlying > ${UNDERLYING_DAYS}-day SMA`,
      rule: (
        <>
          daily EMA {EMA_FAST} crosses above EMA {EMA_SLOW} while daily RSI (14) is above {RSI_MIN}, taken only when what the ETF tracks closes above its {UNDERLYING_DAYS}-day simple moving average that day:{' '}
          <span className="text-slate-300">Banking</span>: {MARKET} above its {MARKET_SHORT_DAYS}-day SMA; <span className="text-slate-300">every other ETF</span>: its underlying index or asset, read from the ETF&apos;s own NAV, above the NAV&apos;s {UNDERLYING_DAYS}-day SMA.
        </>
      ),
      note: (data: SymbolData[]) => {
        if (!sectors) return 'Loading the sector list…';
        const n = { bank: { etfs: 0, all: 0, kept: 0 }, other: { etfs: 0, all: 0, kept: 0 } };
        for (const d of data) {
          const g = isBanking(d.symbol) ? n.bank : n.other;
          const r = underlyingEngine(d.rows, isBanking(d.symbol), data);
          g.etfs++;
          g.all += r.all;
          g.kept += r.signals.length;
        }
        const part = (label: string, g: typeof n.bank) => `${label} (${g.etfs} ETF${g.etfs === 1 ? '' : 's'}) ${g.kept} of ${g.all}`;
        return (
          <>
            EMA cross signals kept by the condition: {part('Banking', n.bank)} · {part('other sectors', n.other)}. The NAV follows the index without the exchange premium or discount, so Nifty ETFs are measured on Nifty 50, gold ETFs on gold and IT ETFs on Nifty IT. The Results tab&apos;s entry filters can be added on top.
          </>
        );
      },
      run,
      columns: [
        { head: 'Measured on', title: 'What the 50-day condition was read on', cell: (s) => (s.basis === 'market' ? MARKET : 'Own NAV') },
        { head: `vs ${UNDERLYING_DAYS}-day`, title: `That value against its ${UNDERLYING_DAYS}-day SMA on the signal day`, cell: (s) => <span className="text-emerald-400">{pct(s.gap, 1)}</span> },
      ],
      pool: { engine: run, name, title: `EMA ${EMA_FAST}/${EMA_SLOW} + underlying ${UNDERLYING_DAYS}-day` },
    };
  }, [sectors, isBanking]);

  return <StarredFlip strategy={strategy} />;
}
