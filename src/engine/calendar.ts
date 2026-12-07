import type { Brand, Holiday, OperatingRule, Process, Weekday } from '../types';
import { WEEKDAYS } from '../types';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local-time ISO date, deliberately not UTC (a roster day is a wall-clock day). */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayIso(): string {
  return isoDate(new Date());
}

export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function monthDates(month: string): string[] {
  const [year, m] = month.split('-').map(Number);
  const dayCount = new Date(year, m, 0).getDate();
  return Array.from({ length: dayCount }, (_, i) => `${month}-${pad2(i + 1)}`);
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const from = new Date(`${start}T00:00:00`);
  const to = new Date(`${end}T00:00:00`);
  for (let d = from; d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    out.push(isoDate(d));
  }
  return out;
}

/** Date arithmetic on wall-clock days, used by the comp-off validity window. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

export function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${year}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  const d = new Date(year, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function weekdayOf(iso: string): Weekday {
  const d = new Date(`${iso}T00:00:00`);
  return WEEKDAYS[(d.getDay() + 6) % 7];
}

export function weekdayName(iso: string): string {
  return DAY_NAMES[new Date(`${iso}T00:00:00`).getDay()];
}

export function dayNumber(iso: string): string {
  return String(Number(iso.slice(8, 10)));
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1].slice(0, 3)}`;
}

export function longDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  const year = iso.slice(0, 4);
  return `${weekdayName(iso).slice(0, 3)} ${d} ${MONTH_NAMES[m - 1]} ${year}`;
}

export function isSunday(iso: string): boolean {
  return weekdayOf(iso) === 'SUN';
}

export function resolveHoliday(
  holidays: Holiday[],
  date: string,
  brandId: string,
): Holiday | null {
  return (
    holidays.find(
      (h) =>
        h.date === date &&
        (h.applies_to_brand_ids.length === 0 || h.applies_to_brand_ids.includes(brandId)),
    ) ?? null
  );
}

export function ruleFor(brand: Brand, process: Process): OperatingRule {
  return process.operating_rule_override ?? brand.operating_rule;
}

/**
 * The brand's calendar on a specific date. A mid-month rule change applies from
 * its `from_date` onwards, so January can be solved differently from December
 * without editing history.
 */
export function brandRuleOn(brand: Brand, date: string): OperatingRule {
  const changes = [...(brand.rule_changes ?? [])]
    .filter((change) => change.from_date <= date)
    .sort((a, b) => a.from_date.localeCompare(b.from_date));
  return changes.length ? changes[changes.length - 1].operating_rule : brand.operating_rule;
}

/** A process override still wins over the brand's dated rule. */
export function ruleOnDate(brand: Brand, process: Process, date: string): OperatingRule {
  return process.operating_rule_override ?? brandRuleOn(brand, date);
}

/** Rule changes that take effect inside a month, newest first. */
export function ruleChangesInMonth(brand: Brand, month: string) {
  return [...(brand.rule_changes ?? [])]
    .filter((change) => change.from_date.startsWith(month))
    .sort((a, b) => a.from_date.localeCompare(b.from_date));
}

export function staffingFloor(process: Process, date: string): number {
  const byDate = process.day_specific_min_headcount[date];
  if (typeof byDate === 'number') return byDate;
  const byWeekday = process.day_specific_min_headcount[weekdayOf(date)];
  if (typeof byWeekday === 'number') return byWeekday;
  return process.min_headcount_default;
}

export interface CalendarResolution {
  operating: boolean;
  closed_reason: string | null;
  required: number;
  holiday: Holiday | null;
}

/** Step A of the engine: is this brand/process operating on this date, and with what floor? */
export function resolveProcessDay(
  brand: Brand,
  process: Process,
  date: string,
  holidays: Holiday[],
): CalendarResolution {
  const rule = ruleOnDate(brand, process, date);
  const weekday = weekdayOf(date);
  const holiday = resolveHoliday(holidays, date, brand.id);
  const floor = staffingFloor(process, date);

  if (rule === 'MON_TO_SAT_EXCEPT_HOLIDAYS') {
    if (weekday === 'SUN') {
      return { operating: false, closed_reason: 'Closed Sundays', required: 0, holiday };
    }
    if (holiday) {
      return {
        operating: false,
        closed_reason: `Holiday — ${holiday.name}`,
        required: 0,
        holiday,
      };
    }
  }

  if (rule === 'DAILY_EXCEPT_HOLIDAYS' && holiday) {
    return {
      operating: false,
      closed_reason: `Holiday — ${holiday.name}`,
      required: 0,
      holiday,
    };
  }

  if (floor <= 0) {
    return { operating: false, closed_reason: 'No staffing floor set', required: 0, holiday };
  }

  return { operating: true, closed_reason: null, required: floor, holiday };
}

export function weekdayShort(iso: string): string {
  return weekdayOf(iso).slice(0, 3);
}
