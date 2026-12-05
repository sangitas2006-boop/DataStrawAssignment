import type {
  AppData,
  Assignment,
  Brand,
  CoverageCell,
  Employee,
  EntryState,
  Process,
  Roster,
  RosterEntry,
  RosterStats,
  TimeOffEntry,
} from '../types';
import { monthDates, resolveProcessDay, weekdayOf, type CalendarResolution } from './calendar';
import { validateRoster } from './validator';

/** Approved time off is a hard block; pending requests are deliberately ignored. */
export function timeOffStateFor(entry: TimeOffEntry): EntryState {
  switch (entry.type) {
    case 'PLANNED_LEAVE':
      return 'LEAVE';
    case 'COMP_OFF':
      return 'COMP_OFF';
    case 'UNAVAILABLE':
      return 'UNAVAILABLE';
    default:
      return 'UNAVAILABLE';
  }
}

/** Effective employment window: mid-month joiners and leavers are not rostered outside it. */
export function employedOn(employee: Employee, date: string): EntryState | null {
  if (employee.joined_on && date < employee.joined_on) return 'NOT_STARTED';
  if (employee.left_on && date > employee.left_on) return 'OFFBOARDED';
  return null;
}

function timeOffOnDate(
  entries: TimeOffEntry[],
  employeeId: string,
  date: string,
): TimeOffEntry | undefined {
  return entries.find(
    (t) =>
      t.employee_id === employeeId &&
      t.status === 'APPROVED' &&
      date >= t.start_date &&
      date <= t.end_date,
  );
}

interface DemandCell {
  process: Process;
  required: number;
  resolution: CalendarResolution;
}

interface BrandDemand {
  brand: Brand;
  cells: DemandCell[];
  open: DemandCell[];
  candidates: string[];
  need: number;
}

export function generateRoster(data: AppData, month: string): Roster {
  const dates = monthDates(month);
  const activeEmployees = data.employees.filter((e) => e.status === 'ACTIVE');
  const brandById = new Map(data.brands.map((b) => [b.id, b]));

  const assignmentsByEmployee = new Map<string, Assignment[]>();
  const processAssignees = new Map<string, string[]>();
  const processesByBrand = new Map<string, Process[]>();
  /** employeeId -> brandId -> processIds they are trained to run. */
  const trainedFor = new Map<string, Map<string, Set<string>>>();

  for (const assignment of data.assignments) {
    const list = assignmentsByEmployee.get(assignment.employee_id) ?? [];
    list.push(assignment);
    assignmentsByEmployee.set(assignment.employee_id, list);

    const assignees = processAssignees.get(assignment.process_id) ?? [];
    if (!assignees.includes(assignment.employee_id)) assignees.push(assignment.employee_id);
    processAssignees.set(assignment.process_id, assignees);

    const byBrand = trainedFor.get(assignment.employee_id) ?? new Map<string, Set<string>>();
    const set = byBrand.get(assignment.brand_id) ?? new Set<string>();
    set.add(assignment.process_id);
    byBrand.set(assignment.brand_id, set);
    trainedFor.set(assignment.employee_id, byBrand);
  }

  for (const process of data.processes) {
    const list = processesByBrand.get(process.brand_id) ?? [];
    list.push(process);
    processesByBrand.set(process.brand_id, list);
  }

  const entries: RosterEntry[] = [];
  const coverage: CoverageCell[] = [];
  /** Soft fairness signals, month-to-date: used only to break ties in allocation. */
  const streak = new Map<string, number>();
  const workedSoFar = new Map<string, number>();

  for (const date of dates) {
    const weekday = weekdayOf(date);
    const workingBrand = new Map<string, string>();
    const workingProcesses = new Map<string, Set<string>>();
    const pulledFrom = new Map<string, string>();
    const blocked = new Map<string, EntryState>();

    const overridesToday = data.overrides.filter((o) => o.date === date);
    const forcedOff = new Set(
      overridesToday.filter((o) => o.kind === 'FORCE_OFF').map((o) => o.employee_id),
    );
    const forcedWork = new Set(
      overridesToday.filter((o) => o.kind === 'WORK_ON_OFF').map((o) => o.employee_id),
    );

    // ---- Step 1: hard availability -------------------------------------------------
    for (const employee of activeEmployees) {
      const employment = employedOn(employee, date);
      if (employment) {
        blocked.set(employee.id, employment);
        continue;
      }
      const timeOff = timeOffOnDate(data.timeOff, employee.id, date);
      if (timeOff) {
        blocked.set(employee.id, timeOffStateFor(timeOff));
        continue;
      }
      if (forcedOff.has(employee.id)) {
        blocked.set(employee.id, 'MANUAL_OFF');
        continue;
      }
      // A weekly off stays hard unless a manager explicitly records WORK_ON_OFF.
      if (employee.default_weekly_offs.includes(weekday) && !forcedWork.has(employee.id)) {
        blocked.set(employee.id, 'WEEKLY_OFF');
      }
    }

    // ---- Step 2: manual assignments are pinned first --------------------------------
    for (const override of overridesToday) {
      if (override.kind !== 'ASSIGN_BRAND' || !override.brand_id) continue;
      if (blocked.has(override.employee_id)) continue;
      const processIds = new Set(trainedFor.get(override.employee_id)?.get(override.brand_id) ?? []);
      if (override.process_id) processIds.add(override.process_id);
      workingBrand.set(override.employee_id, override.brand_id);
      workingProcesses.set(override.employee_id, processIds);
    }

    // ---- Step 3: operating demand per brand -----------------------------------------
    const demands: BrandDemand[] = [];
    const openProcessIdsToday = new Set<string>();

    for (const brand of data.brands) {
      const brandProcesses = processesByBrand.get(brand.id) ?? [];
      if (!brandProcesses.length) continue;
      const cells: DemandCell[] = brandProcesses.map((process) => {
        const resolution = resolveProcessDay(brand, process, date, data.holidays);
        return { process, required: resolution.required, resolution };
      });
      const open = cells.filter((c) => c.resolution.operating);
      for (const cell of open) openProcessIdsToday.add(cell.process.id);
      if (!open.length) continue;

      const candidateSet = new Set<string>();
      for (const cell of open) {
        for (const employeeId of processAssignees.get(cell.process.id) ?? []) {
          if (blocked.has(employeeId)) continue;
          candidateSet.add(employeeId);
        }
      }
      const candidates = [...candidateSet].filter((id) => !workingBrand.has(id));
      const need = Math.max(...open.map((c) => c.required));
      demands.push({ brand, cells, open, candidates, need });
    }

    demands.sort((a, b) => {
      const slackA = a.candidates.length - a.need;
      const slackB = b.candidates.length - b.need;
      if (slackA !== slackB) return slackA - slackB;
      return a.candidates.length - b.candidates.length;
    });

    // ---- Step 4: allocate people; coverage first, primary owners preferred ----------
    for (const demand of demands) {
      const { brand } = demand;
      const chosen = new Set<string>();
      for (const [employeeId, brandId] of workingBrand) {
        if (brandId === brand.id) chosen.add(employeeId);
      }

      const covers = (employeeId: string, processId: string) =>
        workingProcesses.get(employeeId)?.has(processId) ?? false;

      const coverageOf = (processId: string) =>
        [...chosen].filter((id) => covers(id, processId)).length;

      for (let guard = 0; guard < 32; guard += 1) {
        const unmet = demand.open.filter(
          (cell) => coverageOf(cell.process.id) < cell.required,
        );
        if (!unmet.length) break;

        let bestId: string | null = null;
        let bestScore = 0;
        for (const employeeId of demand.candidates) {
          if (chosen.has(employeeId) || workingBrand.has(employeeId)) continue;
          const trained = trainedFor.get(employeeId)?.get(brand.id);
          if (!trained) continue;
          let gain = 0;
          let primaryBonus = 0;
          for (const cell of unmet) {
            if (!trained.has(cell.process.id)) continue;
            gain += 1;
            const isPrimary = data.assignments.some(
              (a) =>
                a.employee_id === employeeId &&
                a.process_id === cell.process.id &&
                a.is_primary_owner,
            );
            if (isPrimary) primaryBonus += 2;
          }
          if (!gain) continue;
          // Fairness tie-break: prefer the person with the shorter current run and
          // the lighter month. It never outranks coverage — 100 points per process.
          const fatiguePenalty =
            Math.max(0, (streak.get(employeeId) ?? 0) - 5) * 6 +
            Math.max(0, (workedSoFar.get(employeeId) ?? 0) - 20);
          const score = gain * 100 + primaryBonus * 10 - fatiguePenalty;
          if (score > bestScore) {
            bestScore = score;
            bestId = employeeId;
          }
        }

        if (!bestId) break;
        chosen.add(bestId);
        workingBrand.set(bestId, brand.id);
        workingProcesses.set(bestId, new Set(trainedFor.get(bestId)?.get(brand.id) ?? []));
      }
    }

    // ---- Step 5: repair remaining gaps by releasing someone whose brand survives it --
    const covers = (employeeId: string, processId: string) =>
      workingProcesses.get(employeeId)?.has(processId) ?? false;

    for (const demand of demands) {
      for (const cell of demand.open) {
        const assignedNow = () =>
          [...workingBrand.entries()].filter(
            ([employeeId, brandId]) =>
              brandId === demand.brand.id && covers(employeeId, cell.process.id),
          ).length;

        for (let guard = 0; guard < 4; guard += 1) {
          if (assignedNow() >= cell.required) break;
          let moved = false;

          // Nobody idle: look for someone whose current brand can absorb the loss.
          for (const employeeId of processAssignees.get(cell.process.id) ?? []) {
            const fromBrand = workingBrand.get(employeeId);
            if (!fromBrand || fromBrand === demand.brand.id) continue;
            if (blocked.has(employeeId)) continue;
            if (!brandStaysCovered(data, date, fromBrand, employeeId, workingBrand, workingProcesses)) {
              continue;
            }
            workingBrand.set(employeeId, demand.brand.id);
            workingProcesses.set(
              employeeId,
              new Set(trainedFor.get(employeeId)?.get(demand.brand.id) ?? []),
            );
            pulledFrom.set(employeeId, fromBrand);
            moved = true;
            break;
          }
          if (!moved) break;
        }
      }
    }

    // ---- Step 6: materialise the day ------------------------------------------------
    for (const employee of activeEmployees) {
      const brandId = workingBrand.get(employee.id);
      let state: EntryState;
      let brand: string | null = null;
      let processIds: string[] = [];
      let note: string | undefined;

      if (brandId) {
        state = 'WORKING';
        brand = brandId;
        processIds = [...(workingProcesses.get(employee.id) ?? [])];
        const from = pulledFrom.get(employee.id);
        if (from) {
          note = `Moved from ${brandById.get(from)?.name ?? from} to plug a gap.`;
        } else if (forcedWork.has(employee.id)) {
          note = 'Weekly off overridden by a manager for this day.';
        }
      } else if (blocked.has(employee.id)) {
        state = blocked.get(employee.id) as EntryState;
      } else {
        const trainedProcesses = data.assignments.filter(
          (a) => a.employee_id === employee.id,
        );
        const hasOpenWork = trainedProcesses.some((a) => openProcessIdsToday.has(a.process_id));
        const onHoliday = trainedProcesses.some((a) =>
          data.holidays.some(
            (h) =>
              h.date === date &&
              (h.applies_to_brand_ids.length === 0 ||
                h.applies_to_brand_ids.includes(a.brand_id)),
          ),
        );
        state = !hasOpenWork && onHoliday ? 'HOLIDAY_OFF' : 'STANDBY';
      }

      entries.push({
        date,
        employee_id: employee.id,
        state,
        brand_id: brand,
        process_ids: processIds,
        pulled_from: pulledFrom.get(employee.id) ?? null,
        note,
      });
      if (state === 'WORKING') {
        streak.set(employee.id, (streak.get(employee.id) ?? 0) + 1);
        workedSoFar.set(employee.id, (workedSoFar.get(employee.id) ?? 0) + 1);
      } else {
        streak.set(employee.id, 0);
      }
    }

    // ---- Step 7: coverage ledger ----------------------------------------------------
    for (const brand of data.brands) {
      for (const process of processesByBrand.get(brand.id) ?? []) {
        const resolution = resolveProcessDay(brand, process, date, data.holidays);
        const employeeIds = [...workingBrand.entries()]
          .filter(
            ([employeeId, brandId]) =>
              brandId === brand.id &&
              (workingProcesses.get(employeeId)?.has(process.id) ?? false),
          )
          .map(([employeeId]) => employeeId);
        const primaries = (processAssignees.get(process.id) ?? []).filter((employeeId) =>
          data.assignments.some(
            (a) =>
              a.employee_id === employeeId &&
              a.process_id === process.id &&
              a.is_primary_owner,
          ),
        );
        coverage.push({
          date,
          brand_id: brand.id,
          process_id: process.id,
          operating: resolution.operating,
          closed_reason: resolution.closed_reason,
          required: resolution.required,
          assigned: employeeIds.length,
          employee_ids: employeeIds,
          primary_available: primaries.some((id) => workingBrand.get(id) === brand.id),
        });
      }
    }
  }

  const conflicts = validateRoster(data, month, entries, coverage);

  return {
    month,
    generated_at: new Date().toISOString(),
    entries,
    coverage,
    conflicts,
    stats: computeStats(data, entries, coverage, conflicts),
  };
}

function brandStaysCovered(
  data: AppData,
  date: string,
  brandId: string,
  excludingEmployeeId: string,
  workingBrand: Map<string, string>,
  workingProcesses: Map<string, Set<string>>,
): boolean {
  const brand = data.brands.find((b) => b.id === brandId);
  if (!brand) return false;
  for (const process of data.processes.filter((p) => p.brand_id === brandId)) {
    const resolution = resolveProcessDay(brand, process, date, data.holidays);
    if (!resolution.operating) continue;
    let count = 0;
    for (const [employeeId, assignedBrand] of workingBrand) {
      if (employeeId === excludingEmployeeId) continue;
      if (assignedBrand !== brandId) continue;
      if (workingProcesses.get(employeeId)?.has(process.id)) count += 1;
    }
    if (count < resolution.required) return false;
  }
  return true;
}

export function computeStats(
  data: AppData,
  entries: RosterEntry[],
  coverage: CoverageCell[],
  conflicts: { severity: string }[],
): RosterStats {
  const tally = (state: EntryState) => entries.filter((e) => e.state === state).length;
  const operatingSlots = coverage.reduce(
    (sum, c) => sum + (c.operating ? c.required : 0),
    0,
  );
  const filledSlots = coverage.reduce(
    (sum, c) => sum + (c.operating ? Math.min(c.assigned, c.required) : 0),
    0,
  );
  const uncoveredProcessDays = coverage.filter(
    (c) => c.operating && c.assigned < c.required,
  ).length;

  // Fairness is measured against each person's own fixed pattern inside their
  // employment window, so a mid-month joiner does not look unfairly treated.
  const month = entries[0]?.date.slice(0, 7);
  const monthDays = month ? monthDates(month) : [];
  const monthStart = monthDays[0];
  const monthEnd = monthDays[monthDays.length - 1];
  const deviations: number[] = [];
  for (const employee of data.employees) {
    if (employee.status !== 'ACTIVE' || !monthStart) continue;
    const windowStart =
      employee.joined_on && employee.joined_on > monthStart ? employee.joined_on : monthStart;
    const windowEnd =
      employee.left_on && employee.left_on < monthEnd ? employee.left_on : monthEnd;
    if (windowStart > windowEnd) continue;
    const expected = monthDays.filter(
      (date) =>
        date >= windowStart &&
        date <= windowEnd &&
        employee.default_weekly_offs.includes(weekdayOf(date)),
    ).length;
    const actual = entries.filter(
      (entry) => entry.employee_id === employee.id && entry.state === 'WEEKLY_OFF',
    ).length;
    deviations.push(actual - expected);
  }
  const fairnessSpread = deviations.length
    ? Math.max(...deviations) - Math.min(...deviations)
    : 0;

  const workingDates = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.state !== 'WORKING') continue;
    const set = workingDates.get(entry.employee_id) ?? new Set<string>();
    set.add(entry.date);
    workingDates.set(entry.employee_id, set);
  }
  let maxConsecutive = 0;
  for (const [employeeId, datesWorked] of workingDates) {
    let run = 0;
    let previous: string | null = null;
    for (const date of [...datesWorked].sort()) {
      if (previous && dayAfter(previous) === date) run += 1;
      else run = 1;
      previous = date;
      if (run > maxConsecutive) maxConsecutive = run;
    }
    void employeeId;
  }

  return {
    employee_count: data.employees.length,
    active_employee_count: data.employees.filter((e) => e.status === 'ACTIVE').length,
    brand_count: data.brands.length,
    process_count: data.processes.length,
    operating_slots: operatingSlots,
    filled_slots: filledSlots,
    coverage_rate: operatingSlots ? (filledSlots / operatingSlots) * 100 : 100,
    working_days: tally('WORKING'),
    weekly_off_days: tally('WEEKLY_OFF'),
    leave_days: tally('LEAVE'),
    comp_off_days: tally('COMP_OFF'),
    holiday_days: tally('HOLIDAY_OFF'),
    standby_days: tally('STANDBY'),
    blocker_count: conflicts.filter((c) => c.severity === 'blocker').length,
    critical_count: conflicts.filter((c) => c.severity === 'critical').length,
    warning_count: conflicts.filter((c) => c.severity === 'warning').length,
    info_count: conflicts.filter((c) => c.severity === 'info').length,
    uncovered_process_days: uncoveredProcessDays,
    fairness_spread: fairnessSpread,
    max_consecutive_days: maxConsecutive,
  };
}

function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/** Single employee month, used by the employee view and CSV export. */
export function employeeMonth(roster: Roster, employeeId: string): RosterEntry[] {
  return roster.entries.filter((e) => e.employee_id === employeeId);
}

export function processesForEmployee(data: AppData, employeeId: string): Process[] {
  const ids = new Set(
    data.assignments.filter((a) => a.employee_id === employeeId).map((a) => a.process_id),
  );
  return data.processes.filter((p) => ids.has(p.id));
}

export function employeeById(data: AppData, id: string): Employee | undefined {
  return data.employees.find((e) => e.id === id);
}
