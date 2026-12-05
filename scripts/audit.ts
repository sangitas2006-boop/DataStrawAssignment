/**
 * Engine smoke check: builds two months from the seed and prints coverage,
 * conflicts and a spot-check of the deliberately broken window.
 * Run with `bun run check`.
 */
import { createSeedData } from '../src/data/seed';
import { generateRoster } from '../src/engine/scheduler';
import { longDate } from '../src/engine/calendar';

const data = createSeedData();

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
