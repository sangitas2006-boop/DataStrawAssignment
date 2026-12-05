import type {
  AppData,
  Roster,
  RosterOverride,
  TimeOffEntry,
  TimeOffStatus,
  TimeOffType,
} from '../types';
import { datesBetween } from '../engine/calendar';
import { uid } from '../lib/utils';

export function addTimeOff(
  data: AppData,
  input: {
    employee_id: string;
    type: TimeOffType;
    start_date: string;
    end_date: string;
    status?: TimeOffStatus;
    note?: string;
  },
): AppData {
  const entry: TimeOffEntry = {
    id: uid('t'),
    employee_id: input.employee_id,
    type: input.type,
    start_date: input.start_date,
    end_date: input.end_date,
    status: input.status ?? 'APPROVED',
    note: input.note ?? '',
  };
  return { ...data, timeOff: [entry, ...data.timeOff] };
}

export function removeTimeOff(data: AppData, id: string): AppData {
  return { ...data, timeOff: data.timeOff.filter((t) => t.id !== id) };
}

/** One manager decision per employee per date: new pins replace older ones. */
export function setOverride(data: AppData, override: RosterOverride): AppData {
  const remaining = data.overrides.filter(
    (o) => !(o.employee_id === override.employee_id && o.date === override.date),
  );
  return { ...data, overrides: [...remaining, override] };
}

export function clearDayOverrides(data: AppData, employeeId: string, date: string): AppData {
  return {
    ...data,
    overrides: data.overrides.filter(
      (o) => !(o.employee_id === employeeId && o.date === date),
    ),
  };
}

export function clearMonthOverrides(data: AppData, month: string): AppData {
  return { ...data, overrides: data.overrides.filter((o) => !o.date.startsWith(month)) };
}

export type DraftAction =
  | 'PLANNED_LEAVE'
  | 'COMP_OFF'
  | 'UNAVAILABLE'
  | 'FORCE_OFF'
  | 'ASSIGN_BRAND';

export interface DraftChange {
  employee_id: string;
  start_date: string;
  end_date: string;
  action: DraftAction;
  brand_id?: string;
  process_id?: string;
}

export function applyDraftChange(data: AppData, change: DraftChange): AppData {
  if (!change.employee_id || !change.start_date) return data;
  const end = change.end_date >= change.start_date ? change.end_date : change.start_date;

  if (change.action === 'PLANNED_LEAVE' || change.action === 'COMP_OFF' || change.action === 'UNAVAILABLE') {
    return addTimeOff(data, {
      employee_id: change.employee_id,
      type: change.action,
      start_date: change.start_date,
      end_date: end,
      status: 'APPROVED',
      note: 'Added from the change simulator.',
    });
  }

  let next = data;
  for (const date of datesBetween(change.start_date, end)) {
    next = setOverride(next, {
      id: uid('o'),
      date,
      employee_id: change.employee_id,
      kind: change.action === 'FORCE_OFF' ? 'FORCE_OFF' : 'ASSIGN_BRAND',
      brand_id: change.action === 'ASSIGN_BRAND' ? change.brand_id : undefined,
      process_id: change.action === 'ASSIGN_BRAND' ? change.process_id : undefined,
      note: 'Added from the change simulator.',
    });
  }
  return next;
}

export function assignCover(
  data: AppData,
  input: { date: string; employee_id: string; brand_id: string; process_id?: string },
): AppData {
  return setOverride(data, {
    id: uid('o'),
    date: input.date,
    employee_id: input.employee_id,
    kind: 'ASSIGN_BRAND',
    brand_id: input.brand_id,
    process_id: input.process_id,
    note: 'Assigned from a conflict suggestion.',
  });
}

export function formatRange(start: string, end: string): string {
  return start === end ? start : `${start} → ${end}`;
}

/**
 * Freeze the current derived roster as the published version. Publishing is a
 * separate layer: it never edits rules, pins or the generated roster, it only
 * records the signed-off employee-days so later changes can be diffed.
 */
export function publishRoster(data: AppData, roster: Roster): AppData {
  const snapshot = {
    month: roster.month,
    published_at: new Date().toISOString(),
    entries: roster.entries.map((entry) => ({ ...entry, process_ids: [...entry.process_ids] })),
    coverage_rate: roster.stats.coverage_rate,
    blocker_count: roster.stats.blocker_count,
    critical_count: roster.stats.critical_count,
  };
  return {
    ...data,
    published: [snapshot, ...(data.published ?? []).filter((p) => p.month !== roster.month)],
  };
}

export function unpublishRoster(data: AppData, month: string): AppData {
  return {
    ...data,
    published: (data.published ?? []).filter((entry) => entry.month !== month),
  };
}
