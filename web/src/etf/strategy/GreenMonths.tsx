import { useEffect, useMemo, useRef, useState } from 'react';
import { loadHistory } from '../analysis/history';
import { pct } from '../format';
import { heat, Pills, tone } from './cells';
import { MONTH_NAMES, monthBars, type MonthBar } from './characterEngine';
import { STAR, STARRED, useEtfList } from './etfList';
import { useSectors } from './sector';
import { BULLISH_MIN_YEARS, BULLISH_RATE, isBullish, tallyMonths } from './bullishMonths';

const th = 'px-2 py-2 sm:px-3';
const td = 'px-2 py-1.5 sm:px-3';
/** How many history files are fetched at once. */
const CONCURRENCY = 8;

type Group = 'starred' | 'all';

/** Background for a share of ETFs green: green above half, red below, stronger further from half. */
function shareBg(share: number) {
  const a = Math.min(1, Math.abs(share - 0.5) * 2);
  return share >= 0.5 ? `rgba(16,185,129,${0.08 + a * 0.5})` : `rgba(244,63,94,${0.08 + a * 0.5})`;
}

interface YearCell {
  year: number;
  green: { symbol: string; ret: number }[];
  red: { symbol: string; ret: number }[];
}

/** Which ETFs closed a calendar month green, year by year, across every ETF loaded. */
export default function GreenMonths() {
  const etfs = useEtfList();
  const sectors = useSectors();
  const [bars, setBars] = useState<Map<string, MonthBar[]>>(new Map());
  const [failed, setFailed] = useState<string[]>([]);
  const [group, setGroup] = useState<Group>('starred');
  const [month, setMonth] = useState<number | null>(null);
  const requested = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  // Load every ETF's history once (the list grows from the curated set to the full manifest).
  useEffect(() => {
    const todo = etfs.map((e) => e.symbol).filter((s) => !requested.current.has(s));
    todo.forEach((s) => requested.current.add(s));
    let live = true;
    let next = 0;
    const worker = async () => {
      while (live && next < todo.length) {
        const s = todo[next++];
        try {
          const b = monthBars(await loadHistory(s));
          if (mounted.current) setBars((m) => new Map(m).set(s, b));
        } catch {
          if (mounted.current) setFailed((f) => [...f, s]);
        }
      }
    };
    for (let i = 0; i < CONCURRENCY; i++) void worker();
    return () => {
      live = false;
      todo.slice(next).forEach((s) => requested.current.delete(s));
    };
  }, [etfs]);

  const symbols = useMemo(() => etfs.map((e) => e.symbol).filter((s) => group === 'all' || STARRED.has(s)), [etfs, group]);
  const loaded = symbols.filter((s) => bars.has(s));
  const failedHere = failed.filter((s) => symbols.includes(s));

  // Default month: the latest finished month in the data.
  const latest = useMemo(() => {
    let best: MonthBar | null = null;
    for (const b of bars.values()) {
      const l = b[b.length - 1];
      if (l && (!best || l.key > best.key)) best = l;
    }
    return best;
  }, [bars]);
  const m = month ?? latest?.month ?? 0;

  /** year → month → green / red ETFs. */
  const grid = useMemo(() => {
    const g = new Map<number, YearCell[]>();
    for (const s of loaded) {
      for (const b of bars.get(s)!) {
        let row = g.get(b.year);
        if (!row) g.set(b.year, (row = MONTH_NAMES.map(() => ({ year: b.year, green: [], red: [] }))));
        (b.ret > 0 ? row[b.month].green : row[b.month].red).push({ symbol: s, ret: b.ret });
      }
    }
    return [...g.entries()].sort((a, b) => b[0] - a[0]);
  }, [loaded, bars]);

  const years = useMemo(
    () =>
      grid
        .map(([, row]) => row[m])
        .filter((c) => c.green.length + c.red.length > 0)
        .map((c) => ({ ...c, green: [...c.green].sort((a, b) => b.ret - a.ret) })),
    [grid, m],
  );

  const perEtf = useMemo(() => {
    const out = loaded
      .map((s) => {
        const b = bars.get(s)!.filter((x) => x.month === m);
        const byYear = new Map(b.map((x) => [x.year, x.ret]));
        const rets = b.map((x) => x.ret);
        return {
          symbol: s,
          byYear,
          n: b.length,
          up: b.filter((x) => x.ret > 0).length,
          avg: rets.length ? rets.reduce((a, x) => a + x, 0) / rets.length : 0,
          best: rets.length ? Math.max(...rets) : 0,
          worst: rets.length ? Math.min(...rets) : 0,
        };
      })
      .filter((r) => r.n > 0);
    return out.sort((a, b) => b.up / b.n - a.up / a.n || b.n - a.n || b.avg - a.avg);
  }, [loaded, bars, m]);

  /** Bullish map: each ETF's green / total years per month, most bullish months first. */
  const bullish = useMemo(
    () =>
      loaded
        .map((s) => {
          const t = tallyMonths(bars.get(s)!);
          return { symbol: s, t, count: t.filter(isBullish).length };
        })
        .sort((a, b) => b.count - a.count || a.symbol.localeCompare(b.symbol)),
    [loaded, bars],
  );
  const bullishPerMonth = MONTH_NAMES.map((_, i) => bullish.filter((r) => isBullish(r.t[i])).length);
  const withBullish = bullish.filter((r) => r.count > 0).length;

  const mostlyGreen = years.filter((y) => y.green.length > y.red.length).length;
  const mostlyRed = years.filter((y) => y.red.length > y.green.length).length;
  const avgShare = years.length ? years.reduce((a, y) => a + y.green.length / (y.green.length + y.red.length), 0) / years.length : 0;
  const starredCount = etfs.filter((e) => STARRED.has(e.symbol)).length;
  const name = MONTH_NAMES[m];

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="text-lg font-semibold text-slate-100">ETFs · Green months</h2>
        <p className="mt-2 text-sm text-slate-400">
          For each calendar month and each year, which ETFs closed the month green: the month&apos;s last close above the last close of the month before. A month with no change counts as not green, and the current month is left out until it ends.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Pills label="ETFs" value={group} options={[{ id: 'starred' as const, label: `${STAR} Starred ${starredCount}` }, { id: 'all' as const, label: `All ${etfs.length} ETFs` }]} onChange={setGroup} />
          <span className="text-sm text-slate-500">
            {loaded.length} of {symbols.length} loaded{loaded.length + failedHere.length < symbols.length ? '…' : ''}
            {failedHere.length > 0 && <span className="text-rose-400"> · failed: {failedHere.join(', ')}</span>}
          </span>
        </div>
        <div className="mt-3">
          <Pills label="Month" value={m} options={MONTH_NAMES.map((n, i) => ({ id: i, label: n }))} onChange={setMonth} />
        </div>
      </section>

      {grid.length > 0 && (
        <>
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">Bullish months map</h3>
            <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
              A month is <b className="text-emerald-400">bullish</b> for an ETF when it closed green in {BULLISH_RATE}% of its years or more, with at least {BULLISH_MIN_YEARS} years of data. {withBullish} of {bullish.length} ETFs have at least one bullish month. The strategies&apos; “Bullish months only” filter trades a signal only when it falls in one of its ETF&apos;s bullish months.
            </p>
            <div className="max-h-[40rem] overflow-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>ETF</th>
                    <th className={th}>Sector</th>
                    <th className={`${th} text-right`}>Bullish months</th>
                    {MONTH_NAMES.map((n, i) => (
                      <th key={n} className={`${th} text-right`}>
                        <button type="button" onClick={() => setMonth(i)} className={i === m ? 'font-semibold text-emerald-300' : 'hover:text-slate-100'}>{n}</button>
                      </th>
                    ))}
                  </tr>
                  <tr className="text-slate-500">
                    <th className={th} colSpan={3}>ETFs bullish in the month</th>
                    {bullishPerMonth.map((c, i) => <th key={i} className={`${th} text-right text-emerald-400`}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {bullish.map((r) => (
                    <tr key={r.symbol} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} text-slate-100`}>{STARRED.has(r.symbol) ? `${STAR} ` : ''}{r.symbol}</td>
                      <td className={`${td} text-slate-400`}>{sectors?.get(r.symbol)?.sector ?? '–'}</td>
                      <td className={`${td} text-right text-slate-100`}>{r.count}</td>
                      {r.t.map((x, i) => {
                        const on = isBullish(x);
                        return (
                          <td key={i} title={x.n ? `${x.up} of ${x.n} years green` : 'no data'} className={`${td} text-right ${on ? 'bg-emerald-500/25 font-medium text-emerald-300' : 'text-slate-500'}`}>
                            {x.n ? `${Math.round((x.up / x.n) * 100)}%` : '–'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Each cell is the share of years the month closed green; highlighted cells are bullish. Counted over each ETF&apos;s whole history.</p>
          </section>

          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">ETFs green, every month and year</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Year</th>
                    {MONTH_NAMES.map((n, i) => (
                      <th key={n} className={`${th} text-right`}>
                        <button type="button" onClick={() => setMonth(i)} className={i === m ? 'font-semibold text-emerald-300' : 'hover:text-slate-100'}>{n}</button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grid.map(([y, row]) => (
                    <tr key={y} className="border-t border-slate-800/70">
                      <td className={`${td} text-slate-100`}>{y}</td>
                      {row.map((c, i) => {
                        const n = c.green.length + c.red.length;
                        return (
                          <td
                            key={i}
                            onClick={() => n && setMonth(i)}
                            className={`${td} text-right text-slate-100 ${n ? 'cursor-pointer' : ''} ${i === m ? 'outline outline-1 -outline-offset-1 outline-emerald-400/60' : ''}`}
                            style={n ? { background: shareBg(c.green.length / n) } : undefined}
                          >
                            {n ? `${c.green.length}/${n}` : <span className="text-slate-700">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Each cell is green ETFs / ETFs with data for that month. Click a cell or a month to list its ETFs below.</p>
          </section>

          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">{name} · green ETFs each year</h3>
            <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
              Over {years.length} years of {name}: more ETFs green than red in {mostlyGreen}, more red than green in {mostlyRed}; on average {(avgShare * 100).toFixed(0)}% of the ETFs with data were green.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>Year</th>
                    <th className={`${th} text-right`}>ETFs with data</th>
                    <th className={`${th} text-right`}>Green</th>
                    <th className={`${th} text-right`}>Red</th>
                    <th className={`${th} text-right`}>Share green</th>
                    <th className={`${th} text-right`}>Average return</th>
                    <th className={th}>Green ETFs (best first)</th>
                  </tr>
                </thead>
                <tbody>
                  {years.map((y) => {
                    const n = y.green.length + y.red.length;
                    const all = [...y.green, ...y.red];
                    const avg = all.reduce((a, x) => a + x.ret, 0) / n;
                    return (
                      <tr key={y.year} className="border-t border-slate-800/70 align-top">
                        <td className={`${td} whitespace-nowrap text-slate-100`}>{y.year}</td>
                        <td className={`${td} text-right text-slate-300`}>{n}</td>
                        <td className={`${td} text-right text-emerald-400`}>{y.green.length}</td>
                        <td className={`${td} text-right text-rose-400`}>{y.red.length}</td>
                        <td className={`${td} text-right text-slate-100`} style={{ background: shareBg(y.green.length / n) }}>{((y.green.length / n) * 100).toFixed(0)}%</td>
                        <td className={`${td} text-right ${tone(avg)}`}>{pct(avg)}</td>
                        <td className={td}>
                          <div className="flex flex-wrap gap-1">
                            {y.green.length ? (
                              y.green.map((g) => (
                                <span key={g.symbol} className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-300">
                                  {STARRED.has(g.symbol) ? `${STAR} ` : ''}{g.symbol} {pct(g.ret, 1)}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-600">none</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-base font-semibold text-slate-100">{name} · each ETF by year</h3>
            <div className="max-h-[40rem] overflow-auto rounded-xl border border-slate-800">
              <table className="w-full whitespace-nowrap text-xs sm:text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400">
                  <tr>
                    <th className={th}>ETF</th>
                    <th className={th}>Sector</th>
                    <th className={`${th} text-right`}>Years green</th>
                    <th className={`${th} text-right`}>Average</th>
                    <th className={`${th} text-right`}>Best</th>
                    <th className={`${th} text-right`}>Worst</th>
                    {years.map((y) => <th key={y.year} className={`${th} text-right`}>{y.year}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {perEtf.map((r) => (
                    <tr key={r.symbol} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className={`${td} text-slate-100`}>{STARRED.has(r.symbol) ? `${STAR} ` : ''}{r.symbol}</td>
                      <td className={`${td} text-slate-400`}>{sectors?.get(r.symbol)?.sector ?? '–'}</td>
                      <td className={`${td} text-right text-slate-300`}>{r.up}/{r.n} ({((r.up / r.n) * 100).toFixed(0)}%)</td>
                      <td className={`${td} text-right ${tone(r.avg)}`}>{pct(r.avg)}</td>
                      <td className={`${td} text-right text-emerald-400`}>{pct(r.best, 1)}</td>
                      <td className={`${td} text-right text-rose-400`}>{pct(r.worst, 1)}</td>
                      {years.map((y) => {
                        const v = r.byYear.get(y.year);
                        return (
                          <td key={y.year} className={`${td} text-right text-slate-100`} style={v === undefined ? undefined : { background: heat(v) }}>
                            {v === undefined ? <span className="text-slate-700">–</span> : pct(v, 1)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Sorted by the share of years green, then by years of data. “–” means the ETF has no data for that year&apos;s {name}.</p>
          </section>
        </>
      )}
    </div>
  );
}
