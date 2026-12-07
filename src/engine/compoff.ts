/**
 * Comp-off ledger.
 *
 * Working a configured rest day or public holiday is a trade: the person loses a
 * day off now and is owed one back. The trade is only visible if it is tracked, so
 * every `WORK_ON_OFF` pin on a rest day earns exactly one credit, valid for
 * `COMP_OFF_VALID_DAYS`, and comp-off days actually taken reduce the balance.
 *
 * The ledger is derived from `AppData` (pins + approved comp-off entries) rather
 * than stored, so it can never drift from the roster: delete the pin and the
 * credit disappears with it.
 */
import type { AppData, Holiday } from '../types';
import { addDays, datesBetween, weekdayOf } from './calendar';

/** A comp off earned by working a rest day lapses if it is not used in this window. */
export const COMP_OFF_VALID_DAYS = 30;

export type CompOffSource = 'WEEKLY_OFF' | 'HOLIDAY';

export interface CompOffCredit {
  override_id: string;
  employee_id: string;
  earned_on: string;
  expires_on: string;
  source: CompOffSource;
  note?: string;
}

export interface CompOffBalance {
  employee_id: string;
  /** Credits earned on or before the reference date. */
  credits: number;
  /** Approved comp-off days used on or before the reference date. */
  taken: number;
  /** Valid credits not yet used. */
  available: number;
  /** Credits that lapsed unused. */
  expired: number;
  /** Comp-off days taken with no credit behind them (granted outside the ledger). */
  outstanding: number;
  next_expiry: string | null;
  /** Valid credits expiring inside the notice window. */
  expiring_soon: number;
}

function brandsForEmployee(data: AppData, employeeId: string): Set<string> {
  return new Set(
    data.assignments.filter((a) => a.employee_id === employeeId).map((a) => a.brand_id),
  );
}

/** A holiday counts if it is global or covers one of the brands this person works. */
function holidayFor(data: AppData, employeeId: string, date: string): Holiday | undefined {
  const brands = brandsForEmployee(data, employeeId);
  return data.holidays.find(
    (holiday) =>
      holiday.date === date &&
      (holiday.applies_to_brand_ids.length === 0 ||
        holiday.applies_to_brand_ids.some((brandId) => brands.has(brandId))),
  );
}

/**
 * Every credit earned by the current pins. A `WORK_ON_OFF` pin on an ordinary
 * working day earns nothing: it is a scheduling decision, not a lost rest day.
 */
export function compOffCredits(data: AppData): CompOffCredit[] {
  const employeeById = new Map(data.employees.map((employee) => [employee.id, employee]));
  const credits: CompOffCredit[] = [];

  for (const override of data.overrides) {
    if (override.kind !== 'WORK_ON_OFF') continue;
    const employee = employeeById.get(override.employee_id);
    if (!employee) continue;

    const holiday = holidayFor(data, employee.id, override.date);
    const weeklyOff = employee.default_weekly_offs.includes(weekdayOf(override.date));
    if (!holiday && !weeklyOff) continue;

    credits.push({
      override_id: override.id,
      employee_id: employee.id,
      earned_on: override.date,
      expires_on: addDays(override.date, COMP_OFF_VALID_DAYS),
      source: holiday ? 'HOLIDAY' : 'WEEKLY_OFF',
      note: override.note,
    });
  }

  return credits.sort((a, b) => a.earned_on.localeCompare(b.earned_on));
}

/**
 * Balances as of a reference date (the month being viewed, not "now", so a month
 * view is deterministic however long the app stays open).
 */
export function compOffLedger(
  data: AppData,
  asOf: string,
  noticeDays = 14,
): Map<string, CompOffBalance> {
  const ledger = new Map<string, CompOffBalance>();
  const credits = compOffCredits(data).filter((credit) => credit.earned_on <= asOf);

  const takenByEmployee = new Map<string, number>();
  for (const request of data.timeOff) {
    if (request.type !== 'COMP_OFF' || request.status !== 'APPROVED') continue;
    const days = datesBetween(request.start_date, request.end_date).filter((date) => date <= asOf)
      .length;
    if (!days) continue;
    takenByEmployee.set(
      request.employee_id,
      (takenByEmployee.get(request.employee_id) ?? 0) + days,
    );
  }

  for (const employee of data.employees) {
    if (employee.status !== 'ACTIVE') continue;
    const own = credits.filter((credit) => credit.employee_id === employee.id);
    const usable = own.filter((credit) => credit.expires_on >= asOf);
    const used = takenByEmployee.get(employee.id) ?? 0;
    const next = [...usable].sort((a, b) => a.expires_on.localeCompare(b.expires_on))[0];

    ledger.set(employee.id, {
      employee_id: employee.id,
      credits: own.length,
      taken: used,
      available: Math.max(0, usable.length - used),
      expired: own.length - usable.length,
      outstanding: Math.max(0, used - usable.length),
      next_expiry: next?.expires_on ?? null,
      expiring_soon: usable.filter(
        (credit) => credit.expires_on <= addDays(asOf, noticeDays),
      ).length,
    });
  }

  return ledger;
}

/** Credits still valid on the reference date, for readable conflict detail. */
export function availableCredits(data: AppData, employeeId: string, asOf: string): CompOffCredit[] {
  return compOffCredits(data).filter(
    (credit) =>
      credit.employee_id === employeeId && credit.earned_on <= asOf && credit.expires_on >= asOf,
  );
}
