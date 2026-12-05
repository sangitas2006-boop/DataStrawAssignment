import type { AppData, Conflict, CoverageCell, Roster } from '../types';
import { STATE_LABEL } from '../types';
import { longDate } from '../engine/calendar';

function escapeCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function rowsToCsv(rows: Array<Array<string | number>>): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

export function rosterCsv(data: AppData, roster: Roster): string {
  const employeeById = new Map(data.employees.map((e) => [e.id, e]));
  const brandById = new Map(data.brands.map((b) => [b.id, b]));
  const processById = new Map(data.processes.map((p) => [p.id, p]));

  const header = [
    'Date',
    'Weekday',
    'Employee',
    'Pod',
    'State',
    'Brand',
    'Processes',
    'Manual override',
    'Note',
  ];
  const rows: Array<Array<string | number>> = [header];

  const sorted = [...roster.entries].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.employee_id.localeCompare(b.employee_id),
  );

  for (const entry of sorted) {
    const employee = employeeById.get(entry.employee_id);
    const pod = data.pods.find((p) => p.id === employee?.pod_id);
    rows.push([
      entry.date,
      longDate(entry.date).slice(0, 3),
      employee?.name ?? entry.employee_id,
      pod?.name ?? '',
      STATE_LABEL[entry.state],
      entry.brand_id ? brandById.get(entry.brand_id)?.name ?? '' : '',
      entry.process_ids
        .map((id) => processById.get(id)?.name ?? id)
        .join(' / '),
      entry.note ? 'yes' : '',
      entry.note ?? '',
    ]);
  }
  return rowsToCsv(rows);
}

export function coverageCsv(data: AppData, coverage: CoverageCell[]): string {
  const brandById = new Map(data.brands.map((b) => [b.id, b]));
  const processById = new Map(data.processes.map((p) => [p.id, p]));
  const employeeById = new Map(data.employees.map((e) => [e.id, e]));
  const rows: Array<Array<string | number>> = [
    ['Date', 'Brand', 'Process', 'Operating', 'Required', 'Assigned', 'Covered by', 'Closed reason'],
  ];
  for (const cell of coverage) {
    rows.push([
      cell.date,
      brandById.get(cell.brand_id)?.name ?? cell.brand_id,
      processById.get(cell.process_id)?.name ?? cell.process_id,
      cell.operating ? 'yes' : 'no',
      cell.required,
      cell.assigned,
      cell.employee_ids.map((id) => employeeById.get(id)?.name ?? id).join(' / '),
      cell.closed_reason ?? '',
    ]);
  }
  return rowsToCsv(rows);
}

export function conflictsCsv(data: AppData, conflicts: Conflict[]): string {
  const brandById = new Map(data.brands.map((b) => [b.id, b]));
  const podById = new Map(data.pods.map((p) => [p.id, p]));
  const processById = new Map(data.processes.map((p) => [p.id, p]));
  const employeeById = new Map(data.employees.map((e) => [e.id, e]));
  const rows: Array<Array<string | number>> = [
    [
      'Severity',
      'Code',
      'Date',
      'Pod',
      'Brand',
      'Process',
      'Employee',
      'Title',
      'Root cause',
      'Impact',
      'Detail',
      'Suggested cover',
    ],
  ];
  for (const conflict of conflicts) {
    rows.push([
      conflict.severity,
      conflict.code,
      conflict.date ?? 'month',
      conflict.scope.pod_id
        ? podById.get(conflict.scope.pod_id)?.name ?? conflict.scope.pod_id
        : '',
      conflict.brand_id ? brandById.get(conflict.brand_id)?.name ?? '' : '',
      conflict.process_id ? processById.get(conflict.process_id)?.name ?? '' : '',
      conflict.employee_id ? employeeById.get(conflict.employee_id)?.name ?? '' : '',
      conflict.title,
      conflict.root_cause,
      conflict.impact ?? '',
      conflict.detail,
      conflict.suggestions
        .map((s) => `${employeeById.get(s.employee_id)?.name ?? s.employee_id} (${s.reason})`)
        .join(' / '),
    ]);
  }
  return rowsToCsv(rows);
}

export function assumptionsCsv(): string {
  return rowsToCsv([
    ['Assumption', 'How Rota Desk handles it'],
    ['Approved leave is a hard block', 'Approved planned leave, comp off and unavailable entries remove the person from allocation.'],
    ['Pending requests are not enforced', 'A pending request is surfaced as a warning but does not change the roster until approved.'],
    ['One brand per person per day', 'An employee works for at most one brand on a date, and covers every process they are trained for within it.'],
    ['Coverage outranks preference', 'Preferred off days are informational; only default weekly offs block work.'],
    ['Weekly offs are hard, gaps are flagged', 'The engine never silently overrides a weekly off; an uncovered operating day becomes a critical flag.'],
    ['Manual edits become pins', 'Manager overrides are stored per date and re-applied on every regeneration.'],
    ['Holidays follow brand calendars', 'A 365-day process still operates on a public holiday; other rules close.'],
    ['Publishing freezes a copy', 'Edits after publish are reported as a Before -> After change log, not written over the published plan.'],
    ['Employment dates are respected', 'A person is not rostered before joined_on or after left_on.'],
    ['Rule changes are dated', 'A brand calendar change applies from its date onwards; earlier days keep the old rule.'],
    ['Fatigue and fairness are reported', 'Runs of 7+ days and weekly-off spreads above two days are warnings, never silent fixes.'],
  ]);
}
