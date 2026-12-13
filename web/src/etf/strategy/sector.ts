// Sector / theme for each ETF. NSE's ETF list only gives the underlying index or asset (e.g. "Nifty PSU Bank"),
// so the sector is derived from that text with ordered keyword rules (first match wins).
import { useEffect, useState } from 'react';

export interface SectorInfo {
  sector: string;
  /** Underlying index / asset as listed by NSE. */
  index: string;
}

const RULES: [RegExp, string][] = [
  [/liquid|1d rate|government securities|rate index/, 'Liquid / Debt'],
  [/silver|slvr/, 'Silver'],
  [/gold/, 'Gold'],
  [/commodit/, 'Commodities'],
  [/nasdaq|fang|hang seng/, 'Global'],
  [/railway|infra/, 'Infrastructure'],
  [/cpse|bharat 22/, 'PSU / CPSE'],
  [/psu bank|psubank/, 'Banking – PSU'],
  [/private bank/, 'Banking – Private'],
  [/\bbank/, 'Banking'],
  [/\bit\b/, 'IT'],
  [/pharma|health/, 'Pharma / Healthcare'],
  [/\bauto/, 'Auto'],
  [/fmcg/, 'FMCG'],
  [/consumption/, 'Consumption'],
  [/metal/, 'Metals'],
  [/realty/, 'Realty'],
  [/defence/, 'Defence'],
  [/manufacturing/, 'Manufacturing'],
  [/capital market/, 'Capital Markets'],
  [/momentum|low ?vol|quality|alpha|value|dividend/, 'Factor / Strategy'],
  [/smallcap/, 'Small Cap'],
  [/midcap/, 'Mid Cap'],
  [/nifty|sensex|bse|s&p/, 'Broad Market'],
];

export function classifySector(symbol: string, assets: string): string {
  const t = `${assets} ${symbol}`.toLowerCase();
  for (const [re, name] of RULES) if (re.test(t)) return name;
  return 'Other';
}

/** Banking, Banking – PSU and Banking – Private. */
export const isBankingSector = (sector: string | undefined) => !!sector?.startsWith('Banking');

let cache: Promise<Map<string, SectorInfo>> | null = null;

export function loadSectors(): Promise<Map<string, SectorInfo>> {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/etf-universe.json`, { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`etf-universe.json HTTP ${r.status}`);
      return r.json() as Promise<{ etfs: { symbol: string; assets?: string }[] }>;
    })
    .then((u) => new Map(u.etfs.map((e) => [e.symbol, { sector: classifySector(e.symbol, e.assets ?? ''), index: e.assets ?? '' }])))
    .catch((e) => {
      cache = null; // allow a retry on the next mount
      throw e;
    });
  return cache;
}

/** Sector map, or null while loading / if the universe file is unavailable (the UI then just omits the sector). */
export function useSectors(): Map<string, SectorInfo> | null {
  const [m, setM] = useState<Map<string, SectorInfo> | null>(null);
  useEffect(() => {
    let live = true;
    loadSectors().then((x) => live && setM(x), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  return m;
}
