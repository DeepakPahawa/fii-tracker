"""Export BTST signal rows (strategies A/B/C) for the web page at #/btst.

Reads daily candles from backtest-lab's data_store, finds each signal at the close of day D
and records the next session's open/high/low/close, so the page can apply any target / stop-loss.
Universe proxy: rank by trailing 1-year median traded value (close x volume), re-ranked daily, kept if rank <= 250.

Run:  <backtest-lab>/.venv/bin/python scripts/btst_export.py [path/to/backtest-lab/data_store]
"""
import json, os, sys
import numpy as np, pandas as pd

STORE = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Documents/Code/backtest-lab/data_store')
OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'public', 'data', 'btst', 'signals.json')
START = pd.Timestamp('2016-12-01')   # ~10 years of signals
MAX_RANK = 250

uni = [l.strip() for l in open(f'{STORE}/universes/NIFTY500.txt') if l.strip() and not l.startswith('#')]
frames = []
for s in uni:
    f = f'{STORE}/candles/NSE/EQUITY/{s}/1D.parquet'
    if not os.path.exists(f): continue
    d = pd.read_parquet(f, columns=['timestamp', 'open', 'high', 'low', 'close', 'volume'])
    d['date'] = d.timestamp.dt.tz_localize(None).dt.normalize()
    d = d[d.date >= '2014-06-01'].drop(columns='timestamp').sort_values('date').reset_index(drop=True)
    if len(d) < 300: continue
    c, h, v = d.close, d.high, d.volume
    d['sym'] = s
    d['ret'] = c.pct_change()
    d['vr'] = v / v.rolling(20).mean().shift()
    d['sma200'] = c.rolling(200).mean()
    d['hh20'] = h.rolling(20).max().shift()
    d['hh52'] = h.rolling(250).max().shift()
    d['tov'] = (c * v).rolling(250).median()
    # Volume Oscillator (5/10, %): (EMA5 - EMA10) / EMA10 of volume, zero-volume days treated as missing (as on the web page).
    vv = v.where(v > 0)
    e5, e10 = vv.ewm(span=5, adjust=False, ignore_na=True).mean(), vv.ewm(span=10, adjust=False, ignore_na=True).mean()
    d['vo'] = ((e5 - e10) / e10 * 100).where(vv.notna())
    for k in ('open', 'high', 'low', 'close'): d['n_' + k] = d[k].shift(-1)
    d['n_date'] = d.date.shift(-1)
    frames.append(d)
P = pd.concat(frames, ignore_index=True)
P = P[P.date >= START].dropna(subset=['n_close', 'tov', 'sma200', 'vr', 'hh52'])
for k in ('open', 'high', 'low', 'close'):   # drop unadjusted split / data glitches
    P = P[(P['n_' + k] / P.close - 1).abs() < 0.25]
P = P[P.ret.abs() < 0.25]
P['rk'] = P.groupby('date').tov.rank(ascending=False, method='first')
P = P[P.rk <= MAX_RANK]

S = {
    'A': (P.close > P.hh20) & (P.ret > .03) & (P.close > P.sma200),
    'B': (P.vr > 2) & (P.ret > .03) & (P.close > P.sma200),
    'C': (P.close >= P.hh52 * .98) & (P.ret > .03) & (P.vr > 1.5),
}
dates = sorted(set(P.date) | set(P.n_date.dropna()))
di = {d: i for i, d in enumerate(dates)}
syms = sorted(P.sym.unique()); si = {s: i for i, s in enumerate(syms)}
out = {'dates': [d.strftime('%Y-%m-%d') for d in dates], 'syms': syms, 'maxRank': MAX_RANK,
       'cols': ['day', 'exitDay', 'sym', 'rank', 'entry', 'nOpen', 'nHigh', 'nLow', 'nClose', 'vo'], 'strategies': {}}
for k, m in S.items():
    x = P[m].sort_values(['date', 'rk'])
    out['strategies'][k] = [[di[r.date], di[r.n_date], si[r.sym], int(r.rk), round(r.close, 2), round(r.n_open, 2),
                             round(r.n_high, 2), round(r.n_low, 2), round(r.n_close, 2),
                             None if pd.isna(r.vo) else round(r.vo, 1)] for r in x.itertuples()]
    print(k, len(x))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print(OUT, os.path.getsize(OUT) // 1024, 'KB', dates[0], dates[-1])
