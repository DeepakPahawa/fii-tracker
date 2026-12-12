#!/usr/bin/env node
// Official daily OHLC + volume for every tracked ETF from the NSE bhavcopy archive
// (sec_bhavdata_full_<DDMMYYYY>.csv, published from 2019-10 on), cached per symbol.
// fetch-history.mjs prefers these bars over Yahoo's: Yahoo fills days it has no trades for with a
// flat zero-volume bar (stale last price or the NAV), which fakes EMA crosses.
//
//   node web/etf-proxy/fetch-nse-bhav.mjs                     # from the last checked day (re-checks RECHECK_DAYS)
//   node web/etf-proxy/fetch-nse-bhav.mjs --from 2019-10-01 [--to 2023-09-01]   # backfill a range
//
// Output: web/public/data/etf-history/nse/<SYMBOL>.csv (date,open,high,low,close,volume) and checked.json.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NSE_ALIASES, SCHEME_CODES } from './history.mjs';

export const ARCHIVE_START = '2019-10-01';
const RECHECK_DAYS = 7; // a day's file can appear late, so the last week is always fetched again

const here = path.dirname(fileURLToPath(import.meta.url));
export const NSE_DIR = path.join(here, '../public/data/etf-history/nse');
const COLS = ['date', 'open', 'high', 'low', 'close', 'volume'];

/** Cached NSE bars for one symbol: Map<yyyy-mm-dd, {open, high, low, close, volume}>. Empty if none. */
export async function loadNseBars(symbol, dir = NSE_DIR) {
  const bars = new Map();
  let text = '';
  try {
    text = await readFile(path.join(dir, `${symbol}.csv`), 'utf8');
  } catch {
    return bars;
  }
  for (const line of text.trim().split('\n').slice(1)) {
    const [date, open, high, low, close, volume] = line.split(',');
    bars.set(date, { open: +open, high: +high, low: +low, close: +close, volume: +volume });
  }
  return bars;
}

const MONTHS = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };

/** EQ-series rows of the tracked ETFs in one bhavcopy, keyed by current symbol. */
function parseBhav(text, wanted) {
  const out = new Map();
  const lines = text.trim().split('\n');
  const head = lines[0].split(',').map((s) => s.trim());
  const col = (n) => head.indexOf(n);
  const [iS, iSe, iD, iO, iH, iL, iC, iV] = ['SYMBOL', 'SERIES', 'DATE1', 'OPEN_PRICE', 'HIGH_PRICE', 'LOW_PRICE', 'CLOSE_PRICE', 'TTL_TRD_QNTY'].map(col);
  if ([iS, iSe, iD, iO, iH, iL, iC, iV].some((i) => i < 0)) return null;
  for (const line of lines.slice(1)) {
    const a = line.split(',').map((s) => s.trim());
    const sym = NSE_ALIASES[a[iS]] ?? a[iS];
    if (a[iSe] !== 'EQ' || !wanted.has(sym)) continue;
    const [dd, mon, yyyy] = a[iD].split('-');
    const bar = { date: `${yyyy}-${MONTHS[mon.toUpperCase()]}-${dd}`, open: +a[iO], high: +a[iH], low: +a[iL], close: +a[iC], volume: +a[iV] };
    if (bar.close > 0 && bar.volume > 0) out.set(sym, bar);
  }
  return out;
}

async function getBhav(date) {
  const [y, m, d] = date.split('-');
  const url = `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${d}${m}${y}.csv`;
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30_000) });
      if (r.status === 404) return null; // holiday, or not published yet
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

async function main() {
  const args = process.argv.slice(2);
  const fromFlag = args.indexOf('--from');
  await mkdir(NSE_DIR, { recursive: true });
  let checked = { to: null };
  try {
    checked = JSON.parse(await readFile(path.join(NSE_DIR, 'checked.json'), 'utf8'));
  } catch { /* first run */ }
  const from = fromFlag >= 0 ? args[fromFlag + 1] : checked.to ? addDays(checked.to, -RECHECK_DAYS) : ARCHIVE_START;
  const toFlag = args.indexOf('--to');
  const today = toFlag >= 0 ? args[toFlag + 1] : new Date(Date.now() + 19800e3).toISOString().slice(0, 10); // IST

  const wanted = new Set(Object.keys(SCHEME_CODES));
  const cache = new Map();
  for (const s of wanted) cache.set(s, await loadNseBars(s));

  let files = 0;
  let failed = 0;
  for (let date = from; date <= today; date = addDays(date, 1)) {
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    try {
      const text = await getBhav(date);
      if (text) {
        const rows = parseBhav(text, wanted);
        if (!rows) throw new Error('not a bhavcopy');
        for (const [sym, { date: d, ...bar }] of rows) cache.get(sym).set(d, bar);
        files++;
      }
    } catch (e) {
      failed++;
      console.error(`✗ ${date} ${e instanceof Error ? e.message : e}`);
    }
    await new Promise((res) => setTimeout(res, 120)); // be polite to the archive
  }

  for (const [sym, bars] of cache) {
    if (!bars.size) continue;
    const dates = [...bars.keys()].sort();
    const csv = [COLS.join(','), ...dates.map((d) => [d, ...COLS.slice(1).map((c) => bars.get(d)[c])].join(','))].join('\n') + '\n';
    await writeFile(path.join(NSE_DIR, `${sym}.csv`), csv);
  }
  const to = checked.to && checked.to > today ? checked.to : today;
  await writeFile(path.join(NSE_DIR, 'checked.json'), JSON.stringify({ from: checked.from && checked.from < from ? checked.from : from, to }, null, 2) + '\n');
  console.log(`NSE bhavcopy ${from} → ${today}: ${files} files, ${failed} failed`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
