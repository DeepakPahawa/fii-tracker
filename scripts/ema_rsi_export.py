"""Export daily OHLCV of the starred ETFs (+ NIFTYBEES benchmark) for the EMA 9/26 + RSI page at #/ema-rsi.

Reads backtest-lab's Kite candles: <store>/candles/NSE/EQUITY/<SYMBOL>/1D.parquet
Run:  <backtest-lab>/.venv/bin/python scripts/ema_rsi_export.py [path/to/backtest-lab/data_store]
"""
import json, os, re, sys
import pandas as pd

STORE = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Documents/Code/backtest-lab/data_store')
ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'web', 'public', 'data', 'ema-rsi', 'etf-daily.json')

src = open(os.path.join(ROOT, 'web', 'src', 'etf', 'strategy', 'etfList.ts')).read()
block = src[src.index('export const STARRED'):]
block = block[:block.index(']);')]
symbols = re.findall(r"'([A-Z0-9&-]+)'", block)
if 'NIFTYBEES' not in symbols: symbols.append('NIFTYBEES')

out, missing = {}, []
for s in symbols:
    f = f'{STORE}/candles/NSE/EQUITY/{s}/1D.parquet'
    if not os.path.exists(f): missing.append(s); continue
    d = pd.read_parquet(f, columns=['timestamp', 'open', 'high', 'low', 'close', 'volume'])
    d['date'] = d.timestamp.dt.tz_localize(None).dt.strftime('%Y-%m-%d')
    d = d.drop_duplicates('date').sort_values('date')
    d = d[(d.close > 0) & (d.high > 0) & (d.low > 0) & (d.open > 0)]
    out[s] = {'d': d.date.tolist(), 'o': d.open.round(4).tolist(), 'h': d.high.round(4).tolist(),
              'l': d.low.round(4).tolist(), 'c': d.close.round(4).tolist(), 'v': d.volume.astype(int).tolist()}
json.dump({'source': 'Kite Connect daily candles via backtest-lab data_store', 'missing': missing, 'symbols': out}, open(OUT, 'w'), separators=(',', ':'))
print(f'{len(out)} ETFs, missing {missing}, {os.path.getsize(OUT)/1e6:.2f} MB')
for s, v in out.items(): print(s, len(v['d']), v['d'][0], v['d'][-1])
