# fii-tracker: repo rules

Tracks FPI/DII/promoter holdings of Indian stocks and backtests ETF and stock strategies.

- `fetcher/`: Python package that downloads filings and writes JSON to `web/public/data/`.
- `scripts/`: Python exports for strategy data (`btst_export.py`, `ema_rsi_export.py`).
- `web/`: React + Vite + TypeScript site. **Its page and strategy rules are in `web/CLAUDE.md`; read it before adding or changing any page or strategy.**
- `.github/workflows/`: daily data refresh (`fetch-daily.yml`) and shareholding fetch.
- `docs/`: design notes.

## Rules that apply everywhere

- No Volume Oscillator on strategy pages, in `scripts/` or in `fetcher/`: it was removed site-wide on 2026-12-11. Since 2026-12-12 it is allowed only as a tested filter in the signal research pages (`web/src/research/`).
- Keep each rule in one CLAUDE.md only; don't copy rules between them.
- Never type a result into the code. Every figure that comes from the data (signal counts, hit rates, CAGR, drawdowns, "N of M", how many ETFs or years) is calculated from the loaded data when the page runs, so it stays right on any data. Only inputs are written as constants (thresholds, targets, cost assumptions, hand-picked lists), and labels that describe them read their size from the constant (e.g. `DEFAULT_EXCLUDED.length`). Sentences built from those figures stay neutral ("X against Y"), not "safer" or "better", because the comparison can flip with new data.
