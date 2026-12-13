// ★ Starred ETFs · 1% dip, +7% target. The Signals tab lists every day an ETF passed the per-ETF buy rules; the Results tab
// buys at most one of them a day and never two ETFs of one category at once. All figures are worked out from the loaded data.
import { useMemo } from 'react';
import { inr, pct } from '../format';
import StarredFlip, { type GroupStrategy } from './StarredFlip';
import { BUY_TIME, SLOTS, DAY_DIP_TARGETS, DAY_FALL, MONTH_DAYS, MONTH_MAX, PER_DAY, VOL_UNITS, dayFall, runDayDip, type DayDipSignal } from './dayDip';

const lowest = DAY_DIP_TARGETS[DAY_DIP_TARGETS.length - 1];

/** ★ Starred ETFs · 1% dip, +7% target. */
export default function StarredDayDip() {
  const strategy = useMemo<GroupStrategy<DayDipSignal>>(() => ({
    name: `${DAY_FALL}% dip · +${lowest}% target`,
    rule: (
      <>
        a buy after {BUY_TIME} on a day the ETF is down {DAY_FALL}% or more against the previous close, its change over {MONTH_DAYS} calendar days is {MONTH_MAX < 0 ? "−" : ""}{Math.abs(MONTH_MAX)}% or lower and the day&apos;s volume is above {inr(VOL_UNITS, 0)} units.
      </>
    ),
    note: <>The daily close stands in for the {BUY_TIME} price. Sell targets start at +{lowest}% and there is no time limit; the Results tab also buys only {PER_DAY} ETF a day and never two ETFs of one category (sector) at once.</>,
    run: runDayDip,
    targets: DAY_DIP_TARGETS,
    columns: [
      { head: '1 day', title: 'Close against the previous close', cell: (s) => <span className="text-rose-400">{pct(s.day, 2)}</span> },
      { head: `${MONTH_DAYS} days`, title: `Close against the close ${MONTH_DAYS} calendar days earlier`, cell: (s) => pct(s.month, 2) },
      { head: 'Volume', title: 'Units traded on the signal day', cell: (s) => inr(s.vol, 0) },
    ],
    pool: {
      engine: runDayDip,
      name: `${DAY_FALL}% dip`,
      title: `${DAY_FALL}% dip · +${lowest}% target`,
      target: lowest,
      excluded: [],
      slots: SLOTS,
      pick: {
        perDay: PER_DAY,
        byCategory: true,
        rank: dayFall,
        rule: <>Only {PER_DAY} ETF is bought a day: the one with the deepest one-day fall. A signal is skipped while an ETF of the same category (sector) is still held; the reason is written in the ledger.</>,
      },
    },
  }), []);
  return <StarredFlip strategy={strategy} />;
}
