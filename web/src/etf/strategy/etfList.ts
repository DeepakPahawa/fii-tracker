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

/** Starred ETFs (the user's shortlist). */
export const STARRED = new Set([
  'SENSEXIETF',
  'MOLOWVOL',
  'PSUBNKBEES',
  'NIFTYQLITY',
  'CONSUMBEES',
  'PHARMABEES',
  'GOLDBEES',
  'MONIFTY500',
  'CPSEETF',
  'SETFGOLD',
  'HEALTHY',
  'DIVOPPBEES',
  'INFRABEES',
  'NV20BEES',
  'HDFCBSE500',
  'QUAL30IETF',
  'NIFTYBEES',
  'AUTOBEES',
  'AXISBNKETF',
  'MID150BEES',
  'JUNIORBEES',
  'MAKEINDIA',
  'BANKBEES',
  'ITBEES',
  'ALPHAETF',
  'COMMOIETF',
  'SILVERBEES',
  'MOMOMENTUM',
  'MAFANG',
  'HDFCSML250',
  'MODEFENCE',
  'METALIETF',
  'FMCGIETF',
  'PVTBANIETF',
]);
export const STAR = '★';
export const starred = (symbol: string) => STARRED.has(symbol);
