/**
 * Engine smoke check: builds two months from the seed and prints coverage,
 * conflicts and a spot-check of the deliberately broken window.
 * Run with `bun run check`.
 */
import { createSeedData } from '../src/data/seed';
import { generateRoster } from '../src/engine/scheduler';
import { generateMonthlyRoster, validateRoster, findReplacementCandidates } from '../src/engine/api';
import { longDate, monthDates, weekdayOf } from '../src/engine/calendar';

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
