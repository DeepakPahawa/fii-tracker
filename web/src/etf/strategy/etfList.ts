import { useEffect, useState } from 'react';
import { ETF_UNIVERSE } from '../universe';

export interface EtfOption {
  symbol: string;
  name: string;
}

const FALLBACK: EtfOption[] = ETF_UNIVERSE.map((e) => ({ symbol: e.symbol, name: e.name }));

/** Every ETF that has a daily history file (from the history manifest); the curated 20 until it loads. */
export function useEtfList(): EtfOption[] {
  const [list, setList] = useState<EtfOption[]>(FALLBACK);
  useEffect(() => {
    let live = true;
    fetch(`${import.meta.env.BASE_URL}data/etf-history/manifest.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<{ etfs: Record<string, { scheme?: string }> }>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((m) => {
        if (!live) return;
        const curated = new Map(FALLBACK.map((e) => [e.symbol, e.name]));
        setList(
          Object.entries(m.etfs)
            .map(([symbol, v]) => ({ symbol, name: curated.get(symbol) ?? v.scheme ?? symbol }))
            .sort((a, b) => a.symbol.localeCompare(b.symbol)),
        );
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return list;
}
