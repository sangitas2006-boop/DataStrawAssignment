/**
 * Engine smoke check: builds two months from the seed and prints coverage,
 * conflicts and a spot-check of the deliberately broken window.
 * Run with `bun run check`.
 */
import { createSeedData } from '../src/data/seed';
import { generateRoster } from '../src/engine/scheduler';
import { generateMonthlyRoster, validateRoster, findReplacementCandidates } from '../src/engine/api';
import { addDays, longDate, monthDates, weekdayOf } from '../src/engine/calendar';
import { compOffCredits, compOffLedger, COMP_OFF_VALID_DAYS } from '../src/engine/compoff';
import type { AppData } from '../src/types';

const data = createSeedData();

// ---------------------------------------------------------------------------
// Contract checks for the code review. Any failure exits non-zero.
// ---------------------------------------------------------------------------
const failures: string[] = [];
let assertions = 0;
const check = (label: string, ok: boolean, detail = '') => {
  assertions += 1;
  if (!ok) failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
};

// 1. Calendar: exact day counts and real weekdays for the chosen month.
const calendarCases: Array<[string, number, string]> = [
  ['2026-02', 28, 'SUN'],
  ['2028-02', 29, 'TUE'],
  ['2026-04', 30, 'WED'],
  ['2026-12', 31, 'TUE'],
];
for (const [month, days, firstWeekday] of calendarCases) {
  const dates = monthDates(month);
  check(
    `calendar ${month} has ${days} days starting ${firstWeekday}`,
    dates.length === days && weekdayOf(dates[0]) === firstWeekday,
    `${dates.length} days starting ${weekdayOf(dates[0])}`,
  );
  check(`calendar ${month} dates are unique`, new Set(dates).size === dates.length);
}
check('leap day is a real date', weekdayOf('2028-02-29') === 'TUE');

// 2. Generator and validator: full employee-days, stable revalidation, structure.
const december = generateMonthlyRoster('2026-12', data);
const activeCount = data.employees.filter((e) => e.status === 'ACTIVE').length;
check(
  'generator covers every active employee-day',
  december.entries.length === monthDates('2026-12').length * activeCount,
  `${december.entries.length} entries for ${activeCount} people`,
);
const revalidated = validateRoster(december, data);
check(
  'validateRoster(roster, state) reproduces the stored conflicts',
  revalidated.length === december.conflicts.length &&
    revalidated.every((conflict, index) => conflict.id === december.conflicts[index].id),
  `${revalidated.length} vs ${december.conflicts.length}`,
);
check(
  'conflicts carry structured scope and affected ids',
  december.conflicts.every(
    (conflict) =>
      conflict.scope !== undefined &&
      Array.isArray(conflict.affectedIds) &&
      Boolean(conflict.id && conflict.code && conflict.severity),
  ),
);

// 3. Candidate finder: ranked, deduplicated, and only hard-available people.
const gaps = december.coverage.filter((c) => c.operating && c.assigned < c.required);
const candidateLists = gaps.map((gap) =>
  findReplacementCandidates(
    { date: gap.date, brand_id: gap.brand_id, process_id: gap.process_id },
    data,
    december,
  ),
);
check(
  'replacement finder returns ranked candidates for at least one gap',
  candidateLists.some((list) => list.length > 0),
);
check(
  'candidates are unique within a gap',
  candidateLists.every(
    (list) => new Set(list.map((candidate) => candidate.employee_id)).size === list.length,
  ),
);
check(
  'finder never proposes someone on leave, comp off or unavailable',
  gaps.every((gap, index) =>
    candidateLists[index].every((candidate) => {
      const entry = december.entries.find(
        (e) => e.employee_id === candidate.employee_id && e.date === gap.date,
      );
      return entry?.state === 'WORKING' || entry?.state === 'STANDBY';
    }),
  ),
);

// 4. Seed shape: roughly 80% of brands rest on one dedicated owner.
const singleOwnerBrands = data.brands.filter((brand) => {
  const processIds = data.processes.filter((p) => p.brand_id === brand.id).map((p) => p.id);
  const primaries = new Set(
    data.assignments
      .filter((a) => a.is_primary_owner && processIds.includes(a.process_id))
      .map((a) => a.employee_id),
  );
  return primaries.size === 1;
});
check(
  'seed keeps ~80% of brands on one dedicated owner',
  singleOwnerBrands.length >= Math.ceil(data.brands.length * 0.75),
  `${singleOwnerBrands.length}/${data.brands.length}`,
);

// 5. Chain repair (two-hop). A manager pin holds one brand at its exact floor, so the
//    brand whose only trained person that is cannot be staffed by a one-hop move.
//    A standby colleague trained on the pinned brand must unlock the swap.
const chainData: AppData = {
  version: 1,
  pods: [{ id: 'pod-test', name: 'Test pod', lead_employee_id: null }],
  employees: [
    {
      id: 'e-mover',
      name: 'Mover',
      pod_id: 'pod-test',
      role: 'Specialist',
      default_weekly_offs: [],
      preferences: { preferred_off_days: [], notes: '' },
      status: 'ACTIVE',
    },
    {
      id: 'e-backfill',
      name: 'Backfill',
      pod_id: 'pod-test',
      role: 'Relief',
      default_weekly_offs: [],
      preferences: { preferred_off_days: [], notes: '' },
      status: 'ACTIVE',
    },
  ],
  brands: [
    {
      id: 'br-source',
      name: 'Source',
      operating_rule: '365_DAYS',
      pod_id: 'pod-test',
      code: 'SRC',
    },
    {
      id: 'br-target',
      name: 'Target',
      operating_rule: '365_DAYS',
      pod_id: 'pod-test',
      code: 'TGT',
    },
  ],
  processes: [
    {
      id: 'pr-source',
      brand_id: 'br-source',
      name: 'Service',
      operating_rule_override: null,
      min_headcount_default: 1,
      day_specific_min_headcount: {},
    },
    {
      id: 'pr-target',
      brand_id: 'br-target',
      name: 'Service',
      operating_rule_override: null,
      min_headcount_default: 1,
      day_specific_min_headcount: {},
    },
  ],
  assignments: [
    {
      id: 'as-1',
      employee_id: 'e-mover',
      brand_id: 'br-source',
      process_id: 'pr-source',
      is_primary_owner: true,
    },
    {
      id: 'as-2',
      employee_id: 'e-mover',
      brand_id: 'br-target',
      process_id: 'pr-target',
      is_primary_owner: true,
    },
    {
      id: 'as-3',
      employee_id: 'e-backfill',
      brand_id: 'br-source',
      process_id: 'pr-source',
      is_primary_owner: false,
    },
  ],
  timeOff: [],
  holidays: [],
  overrides: [
    {
      id: 'ov-1',
      date: '2026-12-01',
      employee_id: 'e-mover',
      kind: 'ASSIGN_BRAND',
      brand_id: 'br-source',
      process_id: 'pr-source',
      note: 'Pinned to Source',
    },
  ],
};

const chainRoster = generateRoster(chainData, '2026-12');
const chainDay = chainRoster.entries.filter((entry) => entry.date === '2026-12-01');
const chainMover = chainDay.find((entry) => entry.employee_id === 'e-mover');
const chainBackfill = chainDay.find((entry) => entry.employee_id === 'e-backfill');
check(
  'chain repair moves the specialist onto the uncovered brand',
  chainMover?.brand_id === 'br-target',
  String(chainMover?.brand_id),
);
check(
  'chain repair backfills the released brand from standby',
  chainBackfill?.brand_id === 'br-source',
  String(chainBackfill?.brand_id),
);
check(
  'chain repair records the two-step trace',
  Boolean(chainMover?.pulled_from === 'br-source' && chainMover?.note?.includes('backfilled')),
  String(chainMover?.note),
);
check(
  'chain repair leaves no uncovered cell in the month',
  chainRoster.coverage.every((cell) => !cell.operating || cell.assigned >= cell.required),
  `${chainRoster.coverage.filter((cell) => cell.operating && cell.assigned < cell.required).length} gaps`,
);

// 6. The lookahead must never buy fatigue protection with coverage.
check(
  'lookahead keeps December coverage',
  december.stats.coverage_rate >= 99.5,
  `${december.stats.coverage_rate.toFixed(1)}%`,
);
check(
  'lookahead keeps December blockers at the modelled absence',
  december.stats.blocker_count <= 3,
  String(december.stats.blocker_count),
);

// 7. Comp-off accrual: a rest day worked is a rest day owed, and the balance is derived.
const compOffCreditsAll = compOffCredits(data);
const devikaCredits = compOffCreditsAll.filter((credit) => credit.employee_id === 'e09');
check(
  'seeded rest-day pins earn comp-off credits',
  devikaCredits.length === 2,
  `${devikaCredits.length} credits`,
);
check(
  'comp-off credits expire 30 days after the day worked',
  compOffCreditsAll.every(
    (credit) => credit.expires_on === addDays(credit.earned_on, COMP_OFF_VALID_DAYS),
  ),
);
check(
  'comp-off balance reports what is still usable',
  compOffLedger(data, '2026-12-31').get('e09')?.available === 2,
  String(compOffLedger(data, '2026-12-31').get('e09')?.available),
);
check(
  'unused comp-off credits lapse after the validity window',
  compOffLedger(data, '2027-02-28').get('e09')?.expired === 2,
  String(compOffLedger(data, '2027-02-28').get('e09')?.expired),
);
const withCompOffTaken: AppData = {
  ...data,
  timeOff: [
    ...data.timeOff,
    {
      id: 't-test-comp',
      employee_id: 'e09',
      type: 'COMP_OFF',
      start_date: '2026-12-20',
      end_date: '2026-12-20',
      status: 'APPROVED',
      note: 'Audit fixture',
    },
  ],
};
check(
  'a comp-off day taken reduces the balance',
  compOffLedger(withCompOffTaken, '2026-12-31').get('e09')?.available === 1,
  String(compOffLedger(withCompOffTaken, '2026-12-31').get('e09')?.available),
);
const ordinaryDayPin: AppData = {
  ...data,
  overrides: [
    { id: 'o-test-day', date: '2026-12-09', employee_id: 'e09', kind: 'WORK_ON_OFF', note: 'Wednesday' },
  ],
};
check(
  'a pin on an ordinary working day earns no credit',
  compOffCredits(ordinaryDayPin).length === 0,
  `${compOffCredits(ordinaryDayPin).length}`,
);
check(
  'validator surfaces the comp-off balance',
  december.conflicts.some(
    (conflict) => conflict.code === 'COMP_OFF_BALANCE' && conflict.employee_id === 'e09',
  ),
);

if (failures.length) {
  throw new Error(
    `Contract checks failed (${failures.length} of ${assertions}):\n${failures
      .map((failure) => `  x ${failure}`)
      .join('\n')}`,
  );
}
console.log(`Contract checks passed (${assertions} assertions).`);

for (const month of ['2026-12', '2027-01', '2026-04']) {
  const roster = generateRoster(data, month);
  const { stats } = roster;
  console.log(`\n=== ${month} ===`);
  console.log(
    `slots ${stats.filled_slots}/${stats.operating_slots} (${stats.coverage_rate.toFixed(
      1,
    )}%) · working ${stats.working_days} · weekly off ${stats.weekly_off_days} · leave ${
      stats.leave_days
    } · holiday ${stats.holiday_days} · standby ${stats.standby_days}`,
  );
  console.log(
    `conflicts: ${stats.blocker_count} blocker, ${stats.critical_count} critical, ${stats.warning_count} warning, ${stats.info_count} info`,
  );
  console.log(
    `gaps ${stats.uncovered_process_days} process-days · weekly-off spread ${stats.fairness_spread} · longest run ${stats.max_consecutive_days}`,
  );

  const byCode = new Map<string, number>();
  for (const conflict of roster.conflicts) {
    byCode.set(conflict.code, (byCode.get(conflict.code) ?? 0) + 1);
  }
  console.log(
    '  codes:',
    [...byCode.entries()].map(([code, count]) => `${code}=${count}`).join(' '),
  );

  const criticals = roster.conflicts.filter((c) => c.severity === 'blocker');
  for (const conflict of criticals.slice(0, 12)) {
    console.log(`  ! ${conflict.date ?? 'month'} ${conflict.title}`);
    console.log(
      `    cover: ${conflict.suggestions
        .map((s) => `${data.employees.find((e) => e.id === s.employee_id)?.name}: ${s.reason}`)
        .join(' | ')}`,
    );
  }

  if (month === '2026-12') {
    const devika = roster.entries.filter(
      (e) => e.employee_id === 'e09' && e.date >= '2026-12-12' && e.date <= '2026-12-18',
    );
    console.log('\nWildroot CS window:');
    for (const entry of devika) {
      console.log(`  ${longDate(entry.date)} ${entry.state} ${entry.brand_id ?? ''}`);
    }
    const vaya = roster.coverage.filter(
      (c) => c.process_id === 'pr-vaya-cs' && c.date >= '2026-12-07' && c.date <= '2026-12-13',
    );
    console.log(
      'Vaya CS week:',
      vaya.map((c) => `${c.date.slice(8)}:${c.assigned}/${c.required}`).join(' '),
    );
    const overAssigned = roster.coverage.filter((c) => c.assigned > c.required);
    console.log(`cells assigned above floor: ${overAssigned.length}`);
  }
}
