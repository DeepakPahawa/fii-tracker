// Daily premium/discount history for the /etf drawer: exchange closing price (Yahoo Finance, free)
// joined with the fund's official end-of-day NAV (AMFI via mfapi.in, free), matched by date.
//
// Why not iNAV history: intraday iNAV is not published free anywhere; end-of-day NAV is. So the
// "spread" here is close vs that day's NAV. Days where either source has no value are skipped.

/** NSE ticker -> AMFI scheme code (looked up via https://api.mfapi.in/mf/search?q=...). */
export const SCHEME_CODES = {
  NIFTYBEES: 140084,
  BANKBEES: 140087,
  ITBEES: 148408,
  PSUBNKBEES: 140089,
  SILVERBEES: 149758,
  GOLDBEES: 140088,
  JUNIORBEES: 140085,
  CPSEETF: 140107,
  SBINIFTY50: 135106,
  NIFTYIETF: 121366,
  BANKNIFTY1: 133122,
  GOLDIETF: 113076,
  SILVERIETF: 149464,
  PHARMABEES: 149008,
  AUTOBEES: 149465,
  FMCGIETF: 149072,
  PVTBANIETF: 147530,
  MID150BEES: 146271,
  ICICIB22: 141957,
  MON100: 114984,
  // Your reference list (matched by ISIN). Old names: SETFGOLD is now SBIGOLD, AXISBNKETF is now BNKETFAXIS.
  SENSEXIETF: 101705,
  MOLOWVOL: 149921,
  NIFTYQLITY: 150497,
  CONSUMBEES: 128331,
  MONIFTY500: 152106,
  HEALTHY: 149262,
  DIVOPPBEES: 128639,
  INFRABEES: 140102,
  NV20BEES: 134782,
  HDFCBSE500: 151376,
  QUAL30IETF: 151907,
  ALPHAETF: 152134,
  COMMOIETF: 151207,
  MOMOMENTUM: 149801,
  BNKETFAXIS: 148559,
  // Matched by ISIN (NSE bhavcopy ISIN = AMFI NAVAll ISIN), not by name. Liquid ETFs as of 2026-11-27.
  LIQUIDCASE: 152327, // Zerodha CASE Nifty 1D Rate Liquid ETF
  LIQUIDBEES: 140086, // Nippon India ETF Nifty 1D Rate Liquid BeES
  TATSILV: 152285, // Tata Silver Exchange Traded Fund
  TATAGOLD: 152284, // Tata Gold Exchange Traded Fund
  HDFCSILVER: 150556, // HDFC Silver ETF
  LIQUID1: 151358, // Kotak Nifty 1D Rate Liquid ETF
  LIQUIDADD: 152555, // DSP BSE Liquid Rate ETF
  HDFCGOLD: 113049, // HDFC Gold ETF
  LIQUIDIETF: 144947, // ICICI Prudential BSE Liquid Rate ETF - IDCW
  GOLDETF: 151416, // Mirae Asset Gold ETF
  SBIGOLD: 111954, // SBI Gold ETF
  MODEFENCE: 152846, // Motilal Oswal Nifty India Defence ETF
  SBISILVER: 152725, // SBI Silver ETF
  MOREALTY: 152541, // Motilal Oswal Nifty Realty ETF
  SILVER: 149779, // Aditya Birla Sun Life Silver ETF
  GOLD1: 106193, // KOTAK GOLD ETF
  GOLDAXIS: 113434, // Axis Gold ETF
  GOLDCASE: 152476, // Zerodha CASE Gold ETF
  SILVERCASE: 153413, // Zerodha CASE Silver ETF
  MAFANG: 148927, // Mirae Asset NYSE FANG+ ETF
  SILVER1: 150948, // Kotak Silver ETF
  HDFCSML250: 151375, // HDFC NIFTY Smallcap 250 ETF
  SILVERAXIS: 150610, // Axis Silver ETF
  MAKEINDIA: 149786, // Mirae Asset Nifty India Manufacturing ETF
  GROWWLIQID: 152891, // Groww Nifty 1D Rate Liquid ETF
  SILVERADD: 150523, // DSP Silver ETF
  BANKIETF: 147483, // ICICI Prudential Nifty Bank ETF
  SILVERBETA: 151730, // UTI Silver Exchange Traded Fund
  MOCAPITAL: 153406, // Motilal Oswal Nifty Capital Market ETF
  SILVERAG: 151779, // Mirae Asset Silver ETF
  METALIETF: 152769, // ICICI Prudential Nifty Metal ETF
  MIDCAPETF: 149918, // Mirae Asset Nifty Midcap 150 ETF
  GOLDBETA: 105463, // UTI - Gold Exchange Traded Fund
  EGOLD: 152193, // Edelweiss Gold ETF
  GROWWSLVR: 153524, // Groww Silver ETF
  NEXT50IETF: 144587, // ICICI Prudential Nifty Next 50 ETF
  GOLDADD: 151737, // DSP Gold ETF
  SMALLCAP: 152455, // Mirae Asset Nifty Smallcap 250 Momentum Quality 100 ETF
  GROWWGOLD: 152957, // Groww Gold ETF
  MOMENTUM50: 152874, // Motilal Oswal Nifty 500 Momentum 50 ETF
  LOWVOLIETF: 141596, // ICICI Prudential Nifty 100 Low Volatility 30 ETF
  GROWWRAIL: 153229, // Groww Nifty India Railways PSU ETF
  GROWWDEFNC: 152845, // Groww Nifty India Defence ETF
  LARGEMID50: 154626, // Mirae Asset BSE LargeMid (60:40) Stable Dividend 50 ETF
  ELMDIV: 154535, // Edelweiss BSE LargeMid (60:40) Stable dividend 50 ETF
  PSUBANKADD: 151888, // DSP Nifty PSU Bank ETF
  ALPHA: 149397, // Kotak Nifty Alpha 50 ETF
  BSE500IETF: 143247, // ICICI Prudential BSE 500 ETF
  ALPL30IETF: 148456, // ICICI Prudential Nifty Alpha Low- Volatility 30 ETF
  MOMENTUM30: 153904, // Kotak Nifty 200 Momentum 30 ETF
  MAHKTECH: 149379, // Mirae Asset Hang Seng TECH ETF
  SILVER001: 154625, // quant Silver ETF
  MIDCAPIETF: 147921, // ICICI Prudential Nifty Midcap 150 ETF
  METAL: 152924, // Mirae Asset Nifty Metal ETF
  ITETF: 152155, // Mirae Asset Nifty IT ETF
  MOM30IETF: 150455, // ICICI Prudential Nifty 200 Momentum 30 ETF
  LOWVOL1: 150000, // Kotak Nifty 100 Low Volatility 30 ETF
  HDFCLOWVOL: 150658, // HDFC NIFTY100 Low Volatility 30 ETF
  ITIETF: 148466, // ICICI Prudential Nifty IT ETF
};

/**
 * Old NSE tickers -> current symbol, so bhavcopy rows from before a rename land on the same ETF.
 * Found by matching each renamed ticker's first-day PREV_CLOSE to the vanished ticker's last close.
 */
export const NSE_ALIASES = {
  SETFGOLD: 'SBIGOLD',
  AXISBNKETF: 'BNKETFAXIS',
  N100: 'MON100',
  NETFAUTO: 'AUTOBEES',
  NETFCONSUM: 'CONSUMBEES',
  NETFDIVOPP: 'DIVOPPBEES',
  NETFIT: 'ITBEES',
  NETFMID150: 'MID150BEES',
  NETFNV20: 'NV20BEES',
  NETFPHARMA: 'PHARMABEES',
  NETFSILVER: 'SILVERBEES',
  HDFCMFGETF: 'HDFCGOLD',
  MAGOLDETF: 'GOLDETF',
  MAMFGETF: 'MAKEINDIA',
  MAM150ETF: 'MIDCAPETF',
  ICICIALPLV: 'ALPL30IETF',
  ICICIBANKN: 'BANKIETF',
  ICICI500: 'BSE500IETF',
  ICICICOMMO: 'COMMOIETF',
  ICICIFMCG: 'FMCGIETF',
  ICICIGOLD: 'GOLDIETF',
  ICICITECH: 'ITIETF',
  ICICILIQ: 'LIQUIDIETF',
  ICICILOVOL: 'LOWVOLIETF',
  ICICIM150: 'MIDCAPIETF',
  ICICIMOM30: 'MOM30IETF',
  ICICINXT50: 'NEXT50IETF',
  ICICINIFTY: 'NIFTYIETF',
  ICICIBANKP: 'PVTBANIETF',
  ICICIQTY30: 'QUAL30IETF',
  ICICISENSX: 'SENSEXIETF',
  ICICISILVE: 'SILVERIETF',
  DSPPSBKETF: 'PSUBANKADD',
  DSPSILVETF: 'SILVERADD',
  KOTAKALPHA: 'ALPHA',
  KOTAKBKETF: 'BANKNIFTY1',
  KOTAKLIQ: 'LIQUID1',
  KOTAKLOVOL: 'LOWVOL1',
  KOTAKGOLD: 'GOLD1',
  KOTAKSILVE: 'SILVER1',
  SILVRETF: 'SILVERAG',
  GOLDETFADD: 'GOLDADD',
  GOLDSHARE: 'GOLDBETA',
  SILVERETF: 'SILVERBETA',
  AXISGOLD: 'GOLDAXIS',
  AXISILVER: 'SILVERAXIS',
  SETFNIF50: 'SBINIFTY50',
};

const CACHE_MS = 60 * 60 * 1000;
/** @type {Map<string, { at: number, body: any }>} */
const cache = new Map();
/** @type {Map<string, Promise<any>>} */
const inflight = new Map();

async function getJson(url, retry = true) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} from ${new URL(url).host}`), { final: true });
    return await r.json();
  } catch (e) {
    if (!retry || e?.final) throw e;
    await new Promise((res) => setTimeout(res, 500));
    return getJson(url, false);
  }
}

/** Yahoo timestamps are bar-open epoch seconds; +5:30 gives the IST calendar date. */
const istDate = (sec) => new Date((sec + 19800) * 1000).toISOString().slice(0, 10);
/** AMFI "dd-mm-yyyy" -> "yyyy-mm-dd". */
const amfiDate = (d) => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;

async function build(symbol) {
  const code = SCHEME_CODES[symbol];
  const [chart, fund] = await Promise.all([
    getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}.NS?range=6mo&interval=1d`),
    getJson(`https://api.mfapi.in/mf/${code}`),
  ]);
  const res = chart?.chart?.result?.[0];
  if (!res?.timestamp) throw new Error('No price history from Yahoo Finance');
  const closes = new Map();
  res.timestamp.forEach((t, i) => {
    const c = res.indicators.quote[0].close[i];
    if (Number.isFinite(c)) closes.set(istDate(t), c);
  });
  const rows = [];
  for (const { date, nav } of fund.data ?? []) {
    const d = amfiDate(date);
    const n = Number.parseFloat(nav);
    const close = closes.get(d);
    if (close === undefined || !Number.isFinite(n) || n <= 0) continue;
    rows.push({ date: d, close: Math.round(close * 100) / 100, nav: n, spreadPct: ((close - n) / n) * 100 });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return { symbol, schemeCode: code, schemeName: fund.meta?.scheme_name ?? '', rows };
}

export async function getHistory(symbol) {
  if (!(symbol in SCHEME_CODES)) throw Object.assign(new Error(`Unknown symbol ${symbol}`), { status: 400 });
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
  if (!inflight.has(symbol)) {
    inflight.set(
      symbol,
      build(symbol)
        .then((body) => (cache.set(symbol, { at: Date.now(), body }), body))
        .finally(() => inflight.delete(symbol)),
    );
  }
  return inflight.get(symbol);
}

/** Handler for GET /api/etf/history?symbol=NIFTYBEES */
export async function historyHandler(req, res) {
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  const symbol = new URL(req.url ?? '/', 'http://localhost').searchParams.get('symbol') ?? '';
  try {
    send(200, await getHistory(symbol));
  } catch (e) {
    send(e?.status ?? 502, { error: e instanceof Error ? e.message : String(e) });
  }
}
