/** Every page in the app, grouped the way the sidebar shows them. The hash path is the URL (#/btst/a). */

export type GroupId = 'markets' | 'etf' | 'btst' | 'momentum' | 'research';

/** A page component. Routes that share one keep a single instance alive, so data loads once. */
export type PageKey = 'fii' | 'etf' | 'strategy' | 'emaRsi' | 'volume' | 'btst' | 'research';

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
  { id: 'research', name: 'Signal research' },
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
    blurb: 'Every ★ ETF where daily EMA 9 crosses above EMA 26 with RSI(14) above 50 and its sector condition holds (banking: Nifty above its short average; index, factor, gold and silver: a trending ADX), then how fast each signal reached +5% down to +1%. EMA, RSI and the conditions can be changed on the page.',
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
    id: 'starred-regime',
    path: '/etf/starred-821',
    group: 'etf',
    name: '★ Starred ETFs · EMA 8/21 + market',
    scope: '★ ETFs · only while Nifty is above its 200-day',
    title: '★ Starred ETFs · EMA 8/21 + market filter',
    blurb: 'Every ★ ETF where daily EMA 8 crosses above EMA 21 with RSI(14) above 50, taken only while NIFTYBEES is above its 200-day average.',
    page: 'strategy',
    view: 'regime',
  },
  {
    id: 'starred-underlying',
    path: '/etf/starred-underlying',
    group: 'etf',
    name: '★ Starred ETFs · Underlying > 50-day',
    scope: '★ ETFs · only while the underlying is above its 50-day',
    title: '★ Starred ETFs · EMA cross + underlying 50-day',
    blurb: 'Every ★ ETF where daily EMA 9 crosses above EMA 26 with RSI(14) above 50, taken only while what it tracks is above its 50-day average: Nifty for banking ETFs, the ETF\'s own NAV (its index or metal) for the rest.',
    page: 'strategy',
    view: 'underlying',
  },
  {
    id: 'starred-dip',
    path: '/etf/starred-dip',
    group: 'etf',
    name: '★ Starred ETFs · 3% down + EMA + RSI',
    scope: '★ ETFs · 8–15% falls in an EMA 50/200 uptrend',
    title: '★ Starred ETFs · 3% down + EMA + RSI',
    blurb: 'Every ★ ETF that falls 8% to 15% from its peak while daily EMA 50 is above EMA 200 (peak with RSI(14) above 50), each fall level on its own, then how fast each signal reached +10% down to +2%.',
    page: 'strategy',
    view: 'dip',
  },
  {
    id: 'starred-daydip',
    path: '/etf/starred-daydip',
    group: 'etf',
    name: '★ Starred ETFs · 1% dip · +7% target',
    scope: '★ ETFs · one buy a day, one per category',
    title: '★ Starred ETFs · 1% dip · +7% target',
    blurb: 'Buy a ★ ETF near the close on a day it is down 1% or more, when its 30-day change is −2.5% or lower and volume is above 5,00,000; one ETF a day, never two of one category, sold at +10% down to +7%.',
    page: 'strategy',
    view: 'daydip',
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
    id: 'character',
    path: '/etf/character',
    group: 'etf',
    name: 'ETF character · dip-buy income',
    scope: 'One ETF · seasons and no-stop dip buys',
    title: 'ETF character · dip-buy income',
    blurb: 'Pick an ETF: which months it rises, falls or stays range bound, and how dip buys of ₹50,000 from a ₹10,00,000 fund, held with no stop-loss until +3%, +2.5% or +2%, did against a 3% income a month. A Green months tab lists which ETFs closed each month green, year by year.',
    page: 'strategy',
    view: 'character',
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

  {
    id: 'research-ema',
    path: '/research/ema',
    group: 'research',
    name: 'EMA pairs',
    scope: '★ ETFs · fast/slow cross grid',
    title: 'Signal research · EMA pairs',
    blurb: 'Which EMA fast/slow cross gives the best entries: every pair tested on the same ★ ETF history, before and from 2021.',
    page: 'research',
    view: 'ema',
  },
  {
    id: 'research-rsi',
    path: '/research/rsi',
    group: 'research',
    name: 'RSI by timeframe',
    scope: 'Daily, weekly and monthly RSI',
    title: 'Signal research · RSI by timeframe',
    blurb: 'RSI length and thresholds on the daily, weekly and monthly charts, on the chosen EMA pair.',
    page: 'research',
    view: 'rsi',
  },
  {
    id: 'research-trend',
    path: '/research/trend-end',
    group: 'research',
    name: 'Trend-ending filters',
    scope: 'Trend, stretch, strength, volume',
    title: 'Signal research · Trend-ending filters',
    blurb: 'Filters that try to keep out entries taken as a trend is ending, on their own and combined.',
    page: 'research',
    view: 'trend',
  },
  {
    id: 'research-exits',
    path: '/research/exits',
    group: 'research',
    name: 'Exits',
    scope: 'Free the money sooner',
    title: 'Signal research · Exits',
    blurb: 'Every exit at every target on the chosen entry: which ones keep money from being locked in a dying trend.',
    page: 'research',
    view: 'exits',
  },
  {
    id: 'research-board',
    path: '/research/leaderboard',
    group: 'research',
    name: 'Leaderboard',
    scope: 'Profit per month locked · CAGR',
    title: 'Signal research · Leaderboard',
    blurb: 'Every variant tested plus the best of each page combined, ranked by profit per month locked or by pool CAGR.',
    page: 'research',
    view: 'board',
  },
  {
    id: 'research-candidate',
    path: '/research/candidate',
    group: 'research',
    name: 'Candidate',
    scope: 'One variant · signals and pool',
    title: 'Signal research · Candidate',
    blurb: 'One research variant in the ★ ETF layout: its signals, days to each target and the pool simulation.',
    page: 'research',
    view: 'candidate',
  },
];

/** Old links keep working. */
const ALIASES: Record<string, string> = {
  '/strategy': '/momentum/one-etf',
  '/btst': '/btst/c',
};

export function currentPath(): string {
  // A query after the path (#/research/candidate?v=…) belongs to the page, not the route.
  const hash = window.location.hash.replace(/^#/, '').split('?')[0].replace(/\/+$/, '');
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
