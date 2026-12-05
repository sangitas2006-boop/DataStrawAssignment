import type { AppData, PublishedRoster, Roster, RosterDiffRow, RosterEntry } from '../types';
import { STATE_LABEL } from '../types';
import { shortDate } from './calendar';

/**
 * Post-publish drift. Publishing freezes the roster; everything after that is a
 * delta the manager can inspect before telling the team. The diff is pure, so it
 * is available without storing a second copy of the rules.
 */
export function publishedFor(data: AppData, month: string): PublishedRoster | undefined {
  return (data.published ?? []).find((entry) => entry.month === month);
}

function keyOf(entry: RosterEntry): string {
  return `${entry.employee_id}|${entry.date}`;
}

function sameEntry(a: RosterEntry, b: RosterEntry | null | undefined): boolean {
  if (!b) return false;
  return (
    a.state === b.state &&
    a.brand_id === b.brand_id &&
    a.process_ids.join(',') === b.process_ids.join(',')
  );
}

function causeFor(data: AppData, row: Omit<RosterDiffRow, 'cause'>): string {
  const employee = data.employees.find((e) => e.id === row.employee_id);
  if (!employee) return 'Person removed from the workspace';
  const leave = data.timeOff.find(
    (t) =>
      t.employee_id === row.employee_id &&
      row.date >= t.start_date &&
      row.date <= t.end_date &&
      t.status === 'APPROVED',
  );
  if (leave && row.after_state && ['LEAVE', 'COMP_OFF', 'UNAVAILABLE'].includes(row.after_state)) {
    return `${leave.type === 'PLANNED_LEAVE' ? 'Leave' : 'Absence'} approved (${leave.id})`;
  }
  if (data.overrides.some((o) => o.employee_id === row.employee_id && o.date === row.date)) {
    return 'Manager pin on this day';
  }
  if (row.change === 'STATE_CHANGED' && row.before_state === 'STANDBY' && row.after_state === 'WORKING') {
    return 'Assigned to cover another absence';
  }
  if (row.change === 'BRAND_CHANGED') return 'Coverage reallocated to another brand';
  if (row.after_state === 'WEEKLY_OFF') return 'Weekly-off pattern changed';
  if (row.after_state === 'NOT_STARTED' || row.after_state === 'OFFBOARDED') {
    return 'Employment dates changed';
  }
  if (row.change === 'REMOVED') return 'Day is no longer in the generated roster';
  return 'Rules or assignments changed';
}

export function diffPublished(
  data: AppData,
  roster: Roster,
  month: string,
): RosterDiffRow[] {
  const published = publishedFor(data, month);
  if (!published) return [];
  const before = new Map<string, RosterEntry>();
  for (const entry of published.entries) before.set(keyOf(entry), entry);
  const after = new Map<string, RosterEntry>();
  for (const entry of roster.entries) after.set(keyOf(entry), entry);

  const keys = new Set([...before.keys(), ...after.keys()]);
  const rows: RosterDiffRow[] = [];
  for (const key of keys) {
    const previous = before.get(key) ?? null;
    const current = after.get(key) ?? null;
    if (previous && current && sameEntry(current, previous)) continue;
    if (!previous && !current) continue;

    const base: Omit<RosterDiffRow, 'cause'> = {
      date: current?.date ?? (previous?.date as string),
      employee_id: current?.employee_id ?? (previous?.employee_id as string),
      before_state: previous?.state ?? null,
      after_state: current?.state ?? null,
      before_brand_id: previous?.brand_id ?? null,
      after_brand_id: current?.brand_id ?? null,
      change: !previous
        ? 'ADDED'
        : !current
          ? 'REMOVED'
          : previous.state !== current.state
            ? 'STATE_CHANGED'
            : previous.brand_id !== current.brand_id
              ? 'BRAND_CHANGED'
              : 'STATE_CHANGED',
    };
    rows.push({ ...base, cause: causeFor(data, base) });
  }
  return rows.sort(
    (a, b) => a.date.localeCompare(b.date) || a.employee_id.localeCompare(b.employee_id),
  );
}

export function describeDay(
  data: AppData,
  state: RosterDiffRow['after_state'],
  brandId: string | null,
): string {
  if (!state) return 'not rostered';
  if (state === 'WORKING') {
    const brand = data.brands.find((b) => b.id === brandId);
    return `Working · ${brand?.name ?? 'brand'}`;
  }
  return STATE_LABEL[state];
}

export function diffSummary(rows: RosterDiffRow[]): string {
  if (!rows.length) return 'No changes since publish';
  const days = new Set(rows.map((row) => row.date));
  return `${rows.length} change${rows.length === 1 ? '' : 's'} on ${days.size} day${
    days.size === 1 ? '' : 's'
  }`;
}

export function shortWindow(rows: RosterDiffRow[]): string {
  if (!rows.length) return '';
  const first = rows[0].date;
  const last = rows[rows.length - 1].date;
  return first === last ? shortDate(first) : `${shortDate(first)}–${shortDate(last)}`;
}
