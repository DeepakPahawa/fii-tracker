// ★ Starred ETFs · EMA cross + RSI with the inputs picked on the page: EMA fast, EMA slow, RSI period and the RSI level the
// signal day must be above. Signals, Results, monthly and yearly figures are all worked out again from the loaded data for
// the chosen inputs; the defaults (9 / 26, RSI 14 above 50) give exactly the reference page.
import { useMemo, useState, type FormEvent } from 'react';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { DEFAULT_SETTINGS, runStRsiFlip, type FlipSettings } from './stRsiFlip';

/** Allowed range of each input; the EMA slow must also be longer than the EMA fast. */
const FIELDS: { key: keyof FlipSettings; label: string; min: number; max: number; hint: string }[] = [
  { key: 'fast', label: 'EMA fast', min: 2, max: 100, hint: 'days' },
  { key: 'slow', label: 'EMA slow', min: 3, max: 300, hint: 'days' },
  { key: 'rsiPeriod', label: 'RSI period', min: 2, max: 50, hint: 'days' },
  { key: 'rsiMin', label: 'RSI above', min: 1, max: 99, hint: 'level' },
];
const STORE = 'starred.settings';

const same = (a: FlipSettings, b: FlipSettings) => FIELDS.every((f) => a[f.key] === b[f.key]);

/** Why `s` can't be run, or null when every input is a whole number in range and fast < slow. */
function invalid(s: Record<keyof FlipSettings, string>): string | null {
  for (const f of FIELDS) {
    const n = Number(s[f.key]);
    if (s[f.key].trim() === '' || !Number.isInteger(n) || n < f.min || n > f.max) return `${f.label} must be a whole number from ${f.min} to ${f.max}.`;
  }
  if (Number(s.fast) >= Number(s.slow)) return 'EMA fast must be shorter than EMA slow.';
  return null;
}

function stored(): FlipSettings {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    const draft = Object.fromEntries(FIELDS.map((f) => [f.key, String(s?.[f.key] ?? '')])) as Record<keyof FlipSettings, string>;
    if (s && !invalid(draft)) return Object.fromEntries(FIELDS.map((f) => [f.key, Number(draft[f.key])])) as unknown as FlipSettings;
  } catch { /* no saved inputs */ }
  return DEFAULT_SETTINGS;
}

const toDraft = (s: FlipSettings) => Object.fromEntries(FIELDS.map((f) => [f.key, String(s[f.key])])) as Record<keyof FlipSettings, string>;

/** ★ Starred ETFs · EMA cross + RSI, with EMA fast / slow and RSI period / level chosen on the page. */
export default function StarredTuned() {
  const [settings, setSettings] = useState<FlipSettings>(stored);
  const [draft, setDraft] = useState(() => toDraft(settings));
  const error = invalid(draft);

  const apply = (next: FlipSettings) => {
    setSettings(next);
    setDraft(toDraft(next));
    try {
      if (same(next, DEFAULT_SETTINGS)) localStorage.removeItem(STORE);
      else localStorage.setItem(STORE, JSON.stringify(next));
    } catch { /* storage unavailable */ }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!error) apply(Object.fromEntries(FIELDS.map((f) => [f.key, Number(draft[f.key])])) as unknown as FlipSettings);
  };
  const changed = !error && FIELDS.some((f) => Number(draft[f.key]) !== settings[f.key]);
  const isDefault = same(settings, DEFAULT_SETTINGS);

  // The engine and the Results signal change only when the inputs are applied, so typing doesn't recalculate the tabs.
  const core = useMemo(() => {
    const { fast, slow, rsiPeriod, rsiMin } = settings;
    const run = (rows: Parameters<typeof runStRsiFlip>[0]) => runStRsiFlip(rows, settings);
    return { run, pool: { engine: run, name: `EMA ${fast}/${slow} + RSI ${rsiPeriod} > ${rsiMin}`, pair: { fast, slow } } };
  }, [settings]);

  const strategy = useMemo<GroupStrategy>(() => {
    const { fast, slow, rsiPeriod, rsiMin } = settings;
    const d = DEFAULT_SETTINGS;
    return {
      name: `EMA ${fast}/${slow} Cross + RSI${rsiPeriod !== d.rsiPeriod || rsiMin !== d.rsiMin ? ` ${rsiPeriod} > ${rsiMin}` : ''}`,
      rule: (
        <>
          daily EMA {fast} crosses above EMA {slow} while daily RSI ({rsiPeriod}) is above {rsiMin}.
        </>
      ),
      controls: (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3 text-sm">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1 text-xs text-slate-400">
              {f.label} <span className="sr-only">({f.hint})</span>
              <input
                type="number"
                inputMode="numeric"
                min={f.min}
                max={f.max}
                step={1}
                value={draft[f.key]}
                onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))}
                className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-accent"
              />
            </label>
          ))}
          <button type="submit" disabled={!changed} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${changed ? 'chip-on' : 'border border-slate-700 text-slate-500'}`}>
            Run
          </button>
          <button type="button" disabled={isDefault && !FIELDS.some((f) => draft[f.key] !== String(DEFAULT_SETTINGS[f.key]))} onClick={() => apply(DEFAULT_SETTINGS)} className="rounded-full border border-slate-700 px-3.5 py-1.5 text-sm text-slate-400 hover:text-slate-100 disabled:opacity-50">
            Reset to {d.fast} / {d.slow} · RSI {d.rsiPeriod} &gt; {d.rsiMin}
          </button>
          {error && <span role="alert" className="text-xs text-rose-300">{error}</span>}
          {!error && changed && <span className="text-xs text-slate-500">Press Run (or Enter) to recalculate both tabs.</span>}
        </form>
      ),
      note: isDefault ? undefined : <>The “EMA {fast} &lt; EMA {slow}” exit on the Results tab follows the same pair. Your inputs are kept in this browser; Reset goes back to the reference rule.</>,
      run: core.run,
      columns: [],
      pool: core.pool,
    };
    // `submit` reads `draft`, so the form is rebuilt as the inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, settings, draft, error, changed, isDefault]);

  return <StarredFlip strategy={strategy} />;
}
