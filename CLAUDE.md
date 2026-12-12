# fii-tracker: repo rules

Tracks FPI/DII/promoter holdings of Indian stocks and backtests ETF and stock strategies.

- `fetcher/`: Python package that downloads filings and writes JSON to `web/public/data/`.
- `scripts/`: Python exports for strategy data (`btst_export.py`, `ema_rsi_export.py`).
- `web/`: React + Vite + TypeScript site. **Its page and strategy rules are in `web/CLAUDE.md`; read it before adding or changing any page or strategy.**
- `.github/workflows/`: daily data refresh (`fetch-daily.yml`) and shareholding fetch.
- `docs/`: design notes.

## Rules that apply everywhere

- No Volume Oscillator anywhere (web, scripts, fetcher): it was removed site-wide on 2026-12-11.
- Keep each rule in one CLAUDE.md only; don't copy rules between them.
