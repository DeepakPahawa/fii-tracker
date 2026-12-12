/** Every page in the app, grouped the way the sidebar shows them. The hash path is the URL (#/btst/a). */

export type GroupId = 'markets' | 'etf' | 'btst' | 'momentum';

/** A page component. Routes that share one keep a single instance alive, so data loads once. */
export type PageKey = 'fii' | 'etf' | 'strategy' | 'emaRsi' | 'volume' | 'btst';

export interface Route {
  id: string;
  path: string;
  group: GroupId;
  /** Sidebar label. */
  name: string;
  /** Second line in the sidebar: what it runs on. */
  scope: string;
  /** Page heading. */
  title: string;
  blurb: string;
  page: PageKey;
  /** Which view of a shared page component this route opens. */
  view?: string;
}

export const GROUPS: { id: GroupId; name: string }[] = [
  { id: 'markets', name: 'Markets' },
  { id: 'etf', name: 'ETF strategies' },
  { id: 'btst', name: 'BTST strategies' },
  { id: 'momentum', name: 'Momentum strategies' },
];

export const ROUTES: Route[] = [
  {
    id: 'fii',
    path: '/',
    group: 'markets',
    name: 'FII holdings',
    scope: 'Nifty 500 · quarterly filings',
    title: 'FII holdings',
    blurb: 'Who holds Nifty 500 stocks: foreign investors, domestic institutions and promoters, from quarterly shareholding filings.',
    page: 'fii',
  },
  {
    id: 'etf',
    path: '/etf',
    group: 'markets',
    name: 'ETF iNAV',
    scope: '20 liquid ETFs · live',
    title: 'ETF iNAV tracker',
    blurb: 'Live NSE prices against NAV: the premium or discount on 20 liquid ETFs.',
    page: 'etf',
  },

  {
    id: 'starred',
    path: '/etf/starred',
    group: 'etf',
    name: '★ Starred ETFs · EMA cross',
    scope: '★ ETFs · signals and pool',
    title: '★ Starred ETFs · EMA cross',
    blurb: 'Every ★ ETF where daily EMA 9 crosses above EMA 26 with RSI(14) above 50, then how fast each signal reached +5% down to +1%.',
    page: 'strategy',
    view: 'starred',
  },
  {
    id: 'starred-smart',
    path: '/etf/starred-smart',
    group: 'etf',
    name: '★ Starred ETFs · Smart',
    scope: '★ ETFs · class-sized pool',
    title: '★ Starred ETFs · Smart',
    blurb: 'The ★ ETF EMA cross graded First, Second or Third Class by the most days any signal took to reach +5%, with the pool split between classes by the share you choose.',
    page: 'strategy',
    view: 'smart',
  },
  {
    id: 'starred-mtf',
    path: '/etf/starred-mtf',
    group: 'etf',
    name: '★ Starred ETFs · MTF + volume',
    scope: '★ ETFs · weekly turn + OBV',
    title: '★ Starred ETFs · Multi-timeframe + volume',
    blurb: 'The ★ ETF EMA cross with RSI above 50, filtered by the 50-day average, a weekly trend that is just turning, and 20 days of rising OBV. Require all three to skip most signals that fell 10% or more, or any two for a steadier pool.',
    page: 'strategy',
    view: 'mtf',
  },
  {
    id: 'ema-rsi',
    path: '/ema-rsi',
    group: 'etf',
    name: 'EMA 9/26 + RSI · Kite data',
    scope: '★ ETFs · Kite daily candles',
    title: 'EMA 9/26 + RSI on Kite data',
    blurb: 'The same EMA cross, run on Kite Connect daily candles: exit rules, entry filters and a pooled-capital simulation.',
    page: 'emaRsi',
  },
  {
    id: 'volume',
    path: '/volume',
    group: 'etf',
    name: 'Volume-confirmed EMA cross',
    scope: '★ ETFs · high-volume days',
    title: 'Volume-confirmed EMA cross',
    blurb: 'EMA 9/26 cross with RSI above 50, taken only on a high-volume day. Results at +4%, +3% and +2%.',
    page: 'volume',
  },
  {
    id: 'ema-cross',
    path: '/etf/ema-cross',
    group: 'etf',
    name: 'EMA 9/26 cross + RSI',
    scope: 'One ETF · full history',
    title: 'EMA 9/26 cross + RSI on one ETF',
    blurb: 'Pick an ETF and list every EMA cross signal in its history, with the days it took to reach each target.',
    page: 'strategy',
    view: 'flip',
  },

  {
    id: 'btst-a',
    path: '/btst/a',
    group: 'btst',
    name: 'Breakout thrust',
    scope: 'Top 50–250 stocks · overnight',
    title: 'BTST · Breakout thrust',
    blurb: 'Buy at the close when a stock clears its 20-day high on a strong up day, sell the next session.',
    page: 'btst',
    view: 'A',
  },
  {
    id: 'btst-b',
    path: '/btst/b',
    group: 'btst',
    name: 'Volume thrust',
    scope: 'Top 50–250 stocks · overnight',
    title: 'BTST · Volume thrust',
    blurb: 'Buy at the close on a strong up day with more than twice the usual volume, sell the next session.',
    page: 'btst',
    view: 'B',
  },
  {
    id: 'btst-c',
    path: '/btst/c',
    group: 'btst',
    name: '52-week-high thrust',
    scope: 'Top 50–250 stocks · overnight',
    title: 'BTST · 52-week-high thrust',
    blurb: 'Buy at the close when a stock pushes to within 2% of its 52-week high on heavy volume, sell the next session.',
    page: 'btst',
    view: 'C',
  },

  {
    id: 'mom-etf',
    path: '/momentum/one-etf',
    group: 'momentum',
    name: 'One ETF, every quarter',
    scope: 'Rolling 3-month returns',
    title: 'Quarterly momentum · one ETF',
    blurb: 'The gain or loss of every rolling 3-month quarter in one ETF’s history, with its trend and RSI at the exit.',
    page: 'strategy',
    view: 'single',
  },
  {
    id: 'mom-quarter',
    path: '/momentum/quarter',
    group: 'momentum',
    name: 'All ETFs, one quarter',
    scope: 'Every ETF side by side',
    title: 'Quarterly momentum · all ETFs',
    blurb: 'Pick a quarter and compare how every ETF did in it. Open any ETF to see all of its quarters.',
    page: 'strategy',
    view: 'scan',
  },
];

/** Old links keep working. */
const ALIASES: Record<string, string> = {
  '/strategy': '/momentum/one-etf',
  '/btst': '/btst/c',
};

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '');
  if (hash) return ALIASES[hash] ?? hash;
  // No hash: a host with SPA fallback may serve /etf or /btst directly.
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const known = [...ROUTES.map((r) => r.path), ...Object.keys(ALIASES)].filter((p) => p !== '/');
  const hit = known.find((p) => pathname.endsWith(p));
  return hit ? ALIASES[hit] ?? hit : '/';
}

export function routeFor(path: string): Route {
  return ROUTES.find((r) => r.path === path) ?? ROUTES[0];
}

export const routeById = (id: string): Route => ROUTES.find((r) => r.id === id) ?? ROUTES[0];

export const href = (r: Route) => `#${r.path}`;
