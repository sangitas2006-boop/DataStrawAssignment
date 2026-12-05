import type {
  AppData,
  Assignment,
  Brand,
  Conflict,
  ConflictCode,
  ConflictScope,
  CoverSuggestion,
  CoverageCell,
  Employee,
  EntryState,
  ImpactLink,
  Process,
  RosterEntry,
  Severity,
} from '../types';
import { RULE_LABEL, SEVERITY_RANK, WEEKDAYS, WEEKDAY_LABEL } from '../types';
import {
  longDate,
  monthDates,
  resolveProcessDay,
  ruleChangesInMonth,
  shortDate,
  weekdayOf,
} from './calendar';

const STATE_CAUSE: Partial<Record<EntryState, string>> = {
  WEEKLY_OFF: 'weekly off',
  LEAVE: 'planned leave',
  COMP_OFF: 'comp off',
  UNAVAILABLE: 'marked unavailable',
  MANUAL_OFF: 'manager override',
  NOT_STARTED: 'starts later this month',
  OFFBOARDED: 'has left the company',
};

/** Every code has a factual one-line cause, even when the card adds detail. */
const DEFAULT_ROOT_CAUSE: Record<ConflictCode, string> = {
  COVERAGE_GAP: 'Approved staffing floor is higher than the number of people allocated.',
  NO_ASSIGNMENTS: 'The process exists but has no assignment records.',
  WORKING_ON_LEAVE: 'A working entry contradicts an approved absence.',
  SINGLE_POINT_OF_FAILURE: 'Only one person is assigned to the process.',
  WEEKLY_OFF_RISK: 'The primary owner does not work on an operating weekday.',
  MULTI_BRAND_IMPACT: 'A person was reallocated across brands to protect a floor.',
  OVERLAP: 'The roster violates the one-brand-per-person-per-day invariant.',
  PREFERENCE_VIOLATION: 'Coverage required a preferred off day to be worked.',
  PENDING_TIME_OFF: 'A request is not approved yet, so it cannot block allocation.',
  COVERED_BY_BACKUP: 'The primary owner is absent and a backup met the floor.',
  CONSECUTIVE_DAYS: 'The plan works one person for a long uninterrupted run.',
  WEEKLY_OFF_FAIRNESS: 'Weekly-off patterns were set per person, not balanced for the month.',
  MONTH_BOUNDARY: 'The absence window extends past the selected month.',
  MID_MONTH_RULE_CHANGE: 'The brand calendar changed inside the selected month.',
};

function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function employedState(employee: Employee, date: string): EntryState | null {
  if (employee.joined_on && date < employee.joined_on) return 'NOT_STARTED';
  if (employee.left_on && date > employee.left_on) return 'OFFBOARDED';
  return null;
}

export function validateRoster(
  data: AppData,
  month: string,
  entries: RosterEntry[],
  coverage: CoverageCell[],
): Conflict[] {
  const conflicts: Conflict[] = [];
  const employeeById = new Map(data.employees.map((e) => [e.id, e]));
  const brandById = new Map(data.brands.map((b) => [b.id, b]));
  const processById = new Map(data.processes.map((p) => [p.id, p]));
  const activeIds = new Set(
    data.employees.filter((e) => e.status === 'ACTIVE').map((e) => e.id),
  );
  const monthDays = monthDates(month);
  const monthStart = monthDays[0];
  const monthEnd = monthDays[monthDays.length - 1];
  const monthSet = new Set(monthDays);

  const entryAt = new Map<string, RosterEntry>();
  for (const entry of entries) entryAt.set(`${entry.employee_id}|${entry.date}`, entry);

  const assignmentsByProcess = new Map<string, Assignment[]>();
  for (const assignment of data.assignments) {
    const list = assignmentsByProcess.get(assignment.process_id) ?? [];
    list.push(assignment);
    assignmentsByProcess.set(assignment.process_id, list);
  }

  const assigneesOf = (processId: string) =>
    (assignmentsByProcess.get(processId) ?? [])
      .map((a) => a.employee_id)
      .filter((id) => activeIds.has(id));

  const nameOf = (id: string) => employeeById.get(id)?.name ?? id;
  const brandName = (id: string | null) => (id ? brandById.get(id)?.name ?? id : 'another brand');

  const push = (
    conflict: Omit<Conflict, 'id' | 'scope' | 'root_cause' | 'impact_chain'> & {
      root_cause?: string;
      impact_chain?: ImpactLink[];
    },
  ) => {
    const { root_cause, impact_chain, ...rest } = conflict;
    const podId = rest.brand_id
      ? brandById.get(rest.brand_id)?.pod_id ?? null
      : rest.employee_id
        ? employeeById.get(rest.employee_id)?.pod_id ?? null
        : null;
    const scope: ConflictScope = {
      date: rest.date,
      pod_id: podId,
      brand_id: rest.brand_id,
      process_id: rest.process_id,
      employee_id: rest.employee_id,
    };
    conflicts.push({
      ...rest,
      id: `${rest.code}:${rest.date ?? 'month'}:${rest.process_id ?? rest.brand_id ?? ''}:${
        rest.employee_id ?? ''
      }`,
      scope,
      root_cause: root_cause ?? DEFAULT_ROOT_CAUSE[rest.code],
      impact_chain: impact_chain ?? [],
    });
  };

  const brandStaysCovered = (date: string, brandId: string, excludeId: string): boolean => {
    const brand = brandById.get(brandId);
    if (!brand) return false;
    for (const process of data.processes.filter((p) => p.brand_id === brandId)) {
      const resolution = resolveProcessDay(brand, process, date, data.holidays);
      if (!resolution.operating) continue;
      let count = 0;
      for (const employeeId of assigneesOf(process.id)) {
        if (employeeId === excludeId) continue;
        const entry = entryAt.get(`${employeeId}|${date}`);
        if (entry?.state === 'WORKING' && entry.brand_id === brandId) count += 1;
      }
      if (count < resolution.required) return false;
    }
    return true;
  };

  /** Longest consecutive run of working days ending on `date` (month-to-date). */
  const runEndingOn = (employeeId: string, date: string): number => {
    let run = 0;
    let cursor = date;
    for (let guard = 0; guard < 31; guard += 1) {
      const entry = entryAt.get(`${employeeId}|${cursor}`);
      if (!entry || entry.state !== 'WORKING') break;
      run += 1;
      const d = new Date(`${cursor}T00:00:00`);
      d.setDate(d.getDate() - 1);
      cursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
    }
    return run;
  };

  const findCover = (date: string, process: Process, brand: Brand): CoverSuggestion[] => {
    const scored: Array<CoverSuggestion & { score: number }> = [];
    for (const employee of data.employees) {
      if (employee.status !== 'ACTIVE') continue;
      const employment = employedState(employee, date);
      if (employment) continue;
      const entry = entryAt.get(`${employee.id}|${date}`);
      if (!entry) continue;
      if (entry.state !== 'WORKING' && entry.state !== 'STANDBY') continue;

      const onProcess = (assignmentsByProcess.get(process.id) ?? []).some(
        (a) => a.employee_id === employee.id,
      );
      const onBrand = data.assignments.some(
        (a) => a.employee_id === employee.id && a.brand_id === brand.id,
      );
      const samePod = employee.pod_id === brand.pod_id;
      const reliefPool = employee.pod_id === 'pod-juniper';
      const run = runEndingOn(employee.id, dayBefore(date));
      const parts: string[] = [];

      if (entry.state === 'WORKING') {
        if (!entry.brand_id || entry.brand_id === brand.id) continue;
        if (!brandStaysCovered(date, entry.brand_id, employee.id)) continue;
        scored.push({
          employee_id: employee.id,
          reason: `Could step off ${brandName(entry.brand_id)} — that brand stays covered`,
          would_release_brand_id: entry.brand_id,
          score: 40 + (onProcess ? 25 : 0) + (onBrand ? 15 : 0),
          score_parts: [
            'releasing brand survives the move',
            onProcess ? `trained on ${process.name}` : `not trained on ${process.name}`,
            `day ${run + 1} of the current run`,
          ],
        });
        continue;
      }

      let score = 10;
      let reason = 'Available today, no assignment on record';
      if (onProcess) {
        score = 100;
        reason = `Trained on ${process.name}, free today`;
        parts.push(`trained on ${process.name} (+100)`);
      } else if (onBrand) {
        score = 80;
        reason = `Already works ${brand.name}, free today`;
        parts.push(`already on ${brand.name} (+80)`);
      } else if (samePod) {
        score = 50;
        reason = 'Pod peer, free today';
        parts.push(`same pod (+50)`);
      } else if (reliefPool) {
        score = 60;
        reason = 'Relief pool, free today';
        parts.push(`relief pool (+60)`);
      } else {
        parts.push('cross-pod (+10)');
      }
      // Fairness: prefer shorter current runs, never enough to outrank training.
      const fatiguePenalty = Math.max(0, run - 5) * 4;
      if (fatiguePenalty) parts.push(`long run (−${fatiguePenalty})`);
      if (entry.state === 'STANDBY') parts.push('unassigned today');
      scored.push({
        employee_id: employee.id,
        reason,
        score: score - fatiguePenalty,
        score_parts: parts,
      });
    }
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(({ employee_id, reason, would_release_brand_id, score, score_parts }) => ({
        employee_id,
        reason,
        would_release_brand_id,
        score,
        score_parts,
      }));
  };

  // ---- 1. Coverage gaps ------------------------------------------------------------
  for (const cell of coverage) {
    if (!cell.operating || cell.assigned >= cell.required) continue;
    const brand = brandById.get(cell.brand_id);
    const process = processById.get(cell.process_id);
    if (!brand || !process) continue;

    const eligible = assigneesOf(process.id);
    const causes: string[] = [];
    const chain: ImpactLink[] = [];
    for (const employeeId of eligible) {
      const entry = entryAt.get(`${employeeId}|${cell.date}`);
      if (!entry) continue;
      if (entry.state === 'WORKING') {
        causes.push(`${nameOf(employeeId)} — covering ${brandName(entry.brand_id)}`);
        if (entry.brand_id && entry.brand_id !== brand.id) {
          chain.push({
            kind: 'brand',
            id: entry.brand_id,
            label: `${brandName(entry.brand_id)} currently holds ${nameOf(employeeId)}`,
          });
        }
        continue;
      }
      const phrase = STATE_CAUSE[entry.state];
      if (phrase) causes.push(`${nameOf(employeeId)} — ${phrase}`);
    }

    const gapSize = cell.required - cell.assigned;
    const detailParts = [
      `${brand.name} needs ${cell.required} on ${process.name} on ${longDate(cell.date)}; ${cell.assigned} rostered.`,
    ];
    if (!eligible.length) {
      detailParts.push('Nobody is assigned to this process, so no availability rule can fix it.');
    } else if (causes.length) {
      detailParts.push(`Assignees: ${causes.join('; ')}.`);
    }
    if (gapSize > 1) detailParts.push(`${gapSize} people short.`);

    const cover = findCover(cell.date, process, brand);
    const steppingOff = cover.find((candidate) => candidate.would_release_brand_id);
    const impact = steppingOff
      ? `Pinning ${nameOf(steppingOff.employee_id)} releases ${brandName(
          steppingOff.would_release_brand_id ?? null,
        )}; the releasing brand is re-checked before the move is accepted.`
      : null;

    push({
      code: 'COVERAGE_GAP',
      severity: 'blocker',
      date: cell.date,
      brand_id: brand.id,
      process_id: process.id,
      employee_id: null,
      title: `${brand.name} · ${process.name} — ${cell.assigned} of ${cell.required} covered`,
      root_cause: `The ${process.name} floor on ${longDate(cell.date)} is ${cell.required}; ${
        causes.length ? causes.join('; ') : 'nobody is trained for it'
      }.`,
      impact,
      impact_chain: chain,
      detail: detailParts.join(' '),
      suggestions: cover,
    });
  }

  // ---- 2. Processes with no assignments at all -------------------------------------
  for (const process of data.processes) {
    const brand = brandById.get(process.brand_id);
    if (!brand) continue;
    if (assigneesOf(process.id).length) continue;
    push({
      code: 'NO_ASSIGNMENTS',
      severity: 'blocker',
      date: null,
      brand_id: brand.id,
      process_id: process.id,
      employee_id: null,
      title: `${brand.name} · ${process.name} has no assigned staff`,
      detail:
        'This process is part of the brand calendar but nobody is trained or assigned to it. Every operating day will read as uncovered until an assignment exists.',
      impact: 'Every operating day in this process will stay at 0 coverage, whatever else changes.',
      suggestions: [],
    });
  }

  // ---- 3. Working against an approved absence (integrity check) --------------------
  for (const entry of entries) {
    if (entry.state !== 'WORKING') continue;
    const absence = data.timeOff.find(
      (t) =>
        t.status === 'APPROVED' &&
        t.employee_id === entry.employee_id &&
        entry.date >= t.start_date &&
        entry.date <= t.end_date,
    );
    if (!absence) continue;
    push({
      code: 'WORKING_ON_LEAVE',
      severity: 'critical',
      date: entry.date,
      brand_id: entry.brand_id,
      process_id: entry.process_ids[0] ?? null,
      employee_id: entry.employee_id,
      title: `${nameOf(entry.employee_id)} is rostered during an approved absence`,
      root_cause: `An approved ${absence.type.toLowerCase().replace('_', ' ')} covers ${shortDate(
        absence.start_date,
      )}–${shortDate(absence.end_date)} but the entry says working.`,
      impact: 'This should never be produced by the engine; it means data was changed outside it.',
      detail: `Approved absence ${absence.id} and the roster disagree on ${longDate(entry.date)}. Clear the pin or remove the absence.`,
      suggestions: [],
    });
  }

  // ---- 4. Single point of failure --------------------------------------------------
  for (const process of data.processes) {
    const brand = brandById.get(process.brand_id);
    if (!brand) continue;
    const assignees = assigneesOf(process.id);
    if (assignees.length !== 1) continue;
    const employee = employeeById.get(assignees[0]);
    if (!employee) continue;
    push({
      code: 'SINGLE_POINT_OF_FAILURE',
      severity: 'warning',
      date: null,
      brand_id: brand.id,
      process_id: process.id,
      employee_id: employee.id,
      title: `${brand.name} · ${process.name} depends on ${employee.name}`,
      root_cause: `${employee.name} is the only person assigned to ${process.name}.`,
      impact: `One leave request closes ${process.name} with no in-system fallback.`,
      impact_chain: [{ kind: 'employee', id: employee.id, label: employee.name }],
      detail: `${employee.name} is the only person assigned. One leave request or resignation closes this process with no in-system fallback.`,
      suggestions: [],
    });
  }

  // ---- 5. Weekly offs versus operating days ----------------------------------------
  for (const process of data.processes) {
    const brand = brandById.get(process.brand_id);
    if (!brand) continue;
    const assignments = assignmentsByProcess.get(process.id) ?? [];
    const primaries = assignments.filter((a) => a.is_primary_owner);
    if (primaries.length !== 1) continue;
    const owner = employeeById.get(primaries[0].employee_id);
    if (!owner) continue;
    const others = assignments
      .filter((a) => a.employee_id !== owner.id)
      .map((a) => employeeById.get(a.employee_id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e));

    const riskyDays = WEEKDAYS.filter((weekday) => {
      if (!owner.default_weekly_offs.includes(weekday)) return false;
      const sampleDate = monthDays.find((d) => weekdayOf(d) === weekday);
      const date = sampleDate ?? monthDays[0];
      if (!date) return false;
      return resolveProcessDay(brand, process, date, []).operating;
    });

    if (!riskyDays.length) continue;
    const freeOnRisk = others.filter((e) =>
      riskyDays.some((day) => !e.default_weekly_offs.includes(day)),
    );
    const dayLabels = riskyDays.map((d) => WEEKDAY_LABEL[d]).join(', ');
    push({
      code: 'WEEKLY_OFF_RISK',
      severity: 'warning',
      date: null,
      brand_id: brand.id,
      process_id: process.id,
      employee_id: owner.id,
      title: `${brand.name} · ${process.name} relies on cover every ${dayLabels}`,
      root_cause: `${owner.name} is off every ${dayLabels} while the process still operates.`,
      impact: freeOnRisk.length
        ? `Cover depends on ${freeOnRisk.map((e) => e.name).join(', ')} being available.`
        : 'No other assignee is free on those days, so each one is a likely gap.',
      detail: freeOnRisk.length
        ? `${owner.name} is off every ${dayLabels} while the process still operates. Cover is expected from ${freeOnRisk
            .map((e) => e.name)
            .join(', ')} — verify that chain before publishing.`
        : `${owner.name} is off every ${dayLabels} while the process still operates, and no other assignee is free on those days.`,
      suggestions: freeOnRisk.map((e) => ({
        employee_id: e.id,
        reason: `Free on ${dayLabels}`,
        score: 60,
        score_parts: [`free on ${dayLabels}`],
      })),
    });
  }

  // ---- 6. Multi-brand impact, with the wider chain ---------------------------------
  for (const entry of entries) {
    if (!entry.pulled_from) continue;
    const otherBrands = [
      ...new Set(
        data.assignments
          .filter((a) => a.employee_id === entry.employee_id && a.brand_id !== entry.brand_id)
          .map((a) => a.brand_id),
      ),
    ]
      .map((id) => brandById.get(id))
      .filter((b): b is Brand => Boolean(b))
      .filter((brand) =>
        data.processes.some(
          (p) => p.brand_id === brand.id && resolveProcessDay(brand, p, entry.date, data.holidays).operating,
        ),
      );
    push({
      code: 'MULTI_BRAND_IMPACT',
      severity: 'warning',
      date: entry.date,
      brand_id: entry.brand_id,
      process_id: entry.process_ids[0] ?? null,
      employee_id: entry.employee_id,
      title: `${nameOf(entry.employee_id)} moved from ${brandName(entry.pulled_from)}`,
      root_cause: `${nameOf(entry.employee_id)} normally covers ${brandName(
        entry.pulled_from,
      )} and was reallocated to protect a floor.`,
      impact: otherBrands.length
        ? `${nameOf(entry.employee_id)} is also trained for ${otherBrands
            .map((b) => b.name)
            .join(', ')}; pulling them again today would create a second gap.`
        : 'This person has no other brand training today, so the move cannot cascade further.',
      impact_chain: otherBrands.map((b) => ({ kind: 'brand', id: b.id, label: b.name })),
      detail: `${nameOf(entry.employee_id)} normally covers ${brandName(
        entry.pulled_from,
      )} but was reallocated on ${longDate(entry.date)} to protect a coverage floor. The original brand is still covered.`,
      suggestions: [],
    });
  }

  // ---- 7. Double booking / roster integrity ----------------------------------------
  if (entryAt.size !== entries.length) {
    push({
      code: 'OVERLAP',
      severity: 'blocker',
      date: null,
      brand_id: null,
      process_id: null,
      employee_id: null,
      title: 'Duplicate roster entries detected',
      impact: 'Any totals computed from this month are unreliable until the duplicate is removed.',
      detail: `${entries.length} entries collapsed into ${entryAt.size} employee-days. Someone is double booked.`,
      suggestions: [],
    });
  }
  for (const entry of entries) {
    if (entry.state !== 'WORKING') continue;
    if (entry.brand_id && entry.process_ids.length) continue;
    push({
      code: 'OVERLAP',
      severity: 'warning',
      date: entry.date,
      brand_id: entry.brand_id,
      process_id: null,
      employee_id: entry.employee_id,
      title: `${nameOf(entry.employee_id)} is working with no process`,
      root_cause: 'The entry says working but no brand process is attached.',
      impact: 'The time is spent but no process floor benefits from it.',
      detail: `Marked working on ${longDate(entry.date)} but no brand process is attached. Check assignments for this person.`,
      suggestions: [],
    });
  }

  // ---- 8. Preferences, aggregated per person ---------------------------------------
  for (const employee of data.employees) {
    if (employee.status !== 'ACTIVE') continue;
    const preferred = employee.preferences.preferred_off_days.filter(
      (day) => !employee.default_weekly_offs.includes(day),
    );
    if (!preferred.length) continue;
    const worked = entries.filter((entry) => {
      if (entry.employee_id !== employee.id || entry.state !== 'WORKING') return false;
      return preferred.includes(weekdayOf(entry.date));
    });
    if (!worked.length) continue;
    push({
      code: 'PREFERENCE_VIOLATION',
      severity: 'info',
      date: null,
      brand_id: null,
      process_id: null,
      employee_id: employee.id,
      title: `${employee.name} works ${worked.length} preferred off day${worked.length > 1 ? 's' : ''}`,
      root_cause: `Preference on record: ${preferred
        .map((d) => WEEKDAY_LABEL[d])
        .join(', ')}; coverage needed the day.`,
      impact: 'Nothing breaks. It is recorded so the conversation can happen with evidence.',
      detail: `Preference on record: ${preferred
        .map((d) => WEEKDAY_LABEL[d])
        .join(', ')}. Coverage outranks preference, so the roster keeps them on. First affected: ${shortDate(
        worked[0].date,
      )}.`,
      suggestions: [],
    });
  }

  // ---- 9. Pending requests that collide with the roster ----------------------------
  for (const request of data.timeOff) {
    if (request.status !== 'PENDING') continue;
    const overlap = entries.filter(
      (entry) =>
        entry.employee_id === request.employee_id &&
        entry.state === 'WORKING' &&
        entry.date >= request.start_date &&
        entry.date <= request.end_date &&
        monthSet.has(entry.date),
    );
    if (!overlap.length) continue;
    const employee = employeeById.get(request.employee_id);
    push({
      code: 'PENDING_TIME_OFF',
      severity: 'warning',
      date: request.start_date,
      brand_id: overlap[0].brand_id,
      process_id: overlap[0].process_ids[0] ?? null,
      employee_id: request.employee_id,
      title: `${employee?.name ?? request.employee_id} is rostered during a pending request`,
      root_cause: `A pending request for ${shortDate(request.start_date)}–${shortDate(
        request.end_date,
      )} is not approved, so it is deliberately not enforced.`,
      impact: `Approving it would remove them from ${overlap.length} rostered day${
        overlap.length > 1 ? 's' : ''
      } and the month would re-solve.`,
      detail: `A pending ${
        request.type === 'PLANNED_LEAVE' ? 'leave' : 'request'
      } for ${shortDate(request.start_date)}–${shortDate(
        request.end_date,
      )} is not enforced until approved. The roster currently works them on ${
        overlap.length
      } day${overlap.length > 1 ? 's' : ''} in that window.`,
      suggestions: [],
    });
  }

  // ---- 10. Covered by backup (the system working, worth surfacing) -----------------
  for (const cell of coverage) {
    if (!cell.operating || cell.assigned < cell.required || cell.assigned === 0) continue;
    if (cell.primary_available) continue;
    const brand = brandById.get(cell.brand_id);
    const process = processById.get(cell.process_id);
    if (!brand || !process) continue;
    const primaries = (assignmentsByProcess.get(process.id) ?? []).filter(
      (a) => a.is_primary_owner,
    );
    const primaryNotes: string[] = [];
    for (const primary of primaries) {
      const entry = entryAt.get(`${primary.employee_id}|${cell.date}`);
      // Weekly offs and manager offs are routine planning, not an absence story.
      if (!entry || entry.state === 'WEEKLY_OFF' || entry.state === 'MANUAL_OFF') continue;
      const phrase = STATE_CAUSE[entry.state];
      if (phrase) primaryNotes.push(`${nameOf(primary.employee_id)} — ${phrase}`);
    }
    if (!primaryNotes.length) continue;
    push({
      code: 'COVERED_BY_BACKUP',
      severity: 'info',
      date: cell.date,
      brand_id: brand.id,
      process_id: process.id,
      employee_id: null,
      title: `${brand.name} · ${process.name} covered by backup`,
      impact: 'Nothing is broken; this is here so the cover chain is visible in the record.',
      detail: `${primaryNotes.join('; ')}. ${cell.employee_ids
        .map(nameOf)
        .join(', ')} carries the process and the floor is met.`,
      suggestions: [],
    });
  }

  // ---- 11. Long uninterrupted runs (fatigue) --------------------------------------
  const workingByEmployee = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.state !== 'WORKING') continue;
    const list = workingByEmployee.get(entry.employee_id) ?? [];
    list.push(entry.date);
    workingByEmployee.set(entry.employee_id, list);
  }
  for (const [employeeId, dates] of workingByEmployee) {
    const employee = employeeById.get(employeeId);
    if (!employee) continue;
    const sorted = [...dates].sort();
    let runStart: string | null = null;
    let previous: string | null = null;
    let length = 0;
    const flush = () => {
      if (!runStart || length < 7) return;
      const runEnd = previous ?? runStart;
      const overridesInRun = data.overrides.filter(
        (o) =>
          o.kind === 'WORK_ON_OFF' &&
          o.employee_id === employeeId &&
          o.date >= runStart! &&
          o.date <= runEnd,
      );
      const overrideText = overridesInRun.length
        ? `${overridesInRun.length} weekly off${overridesInRun.length === 1 ? '' : 's'} (${overridesInRun
            .map((o) => shortDate(o.date))
            .join(', ')}) ${overridesInRun.length === 1 ? 'was' : 'were'} overridden by a manager.`
        : 'Fixed weekly offs did not fall inside this run.';
      push({
        code: 'CONSECUTIVE_DAYS',
        severity: 'warning',
        date: runStart,
        brand_id: null,
        process_id: null,
        employee_id: employeeId,
        title: `${employee.name} works ${length} days without a break`,
        root_cause: `${employee.name} is rostered from ${shortDate(runStart)} to ${shortDate(
          runEnd,
        )}. ${overrideText}`,
        impact:
          length >= 10
            ? 'Ten or more consecutive days is a burnout and error-risk signal; a single leave would also leave no trained cover.'
            : 'Sustained runs reduce recovery time and make absence cover harder to find.',
        impact_chain: [{ kind: 'employee', id: employeeId, label: employee.name }],
        detail: `${length} consecutive working days (${shortDate(runStart)}–${shortDate(
          runEnd,
        )}). ${overrideText} Consider a comp off, or rotate the pattern before the next peak.`,
        suggestions: [],
      });
    };
    for (const date of sorted) {
      if (previous && dayAfter(previous) === date) {
        length += 1;
      } else {
        flush();
        runStart = date;
        length = 1;
      }
      previous = date;
    }
    flush();
  }

  // ---- 12. Weekly-off fairness, measured against each person's own pattern -------
  // Comparing raw off counts would punish a mid-month joiner and reward a long
  // month. Compare actual offs with the offs the fixed pattern implies inside the
  // person's employment window instead: the gap is what the plan changed.
  const deviations = new Map<string, { actual: number; expected: number }>();
  for (const employee of data.employees) {
    if (employee.status !== 'ACTIVE') continue;
    const windowStart = employee.joined_on && employee.joined_on > monthStart
      ? employee.joined_on
      : monthStart;
    const windowEnd = employee.left_on && employee.left_on < monthEnd
      ? employee.left_on
      : monthEnd;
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
    deviations.set(employee.id, { actual, expected });
  }
  if (deviations.size > 1) {
    const ranked = [...deviations.entries()]
      .map(([id, value]) => ({ id, ...value, gap: value.actual - value.expected }))
      .sort((a, b) => a.gap - b.gap);
    const lowest = ranked[0];
    const highest = ranked[ranked.length - 1];
    const spread = highest.gap - lowest.gap;
    if (spread > 1) {
      push({
        code: 'WEEKLY_OFF_FAIRNESS',
        severity: 'warning',
        date: null,
        brand_id: null,
        process_id: null,
        employee_id: lowest.id,
        title: `${nameOf(lowest.id)} loses ${Math.abs(lowest.gap)} weekly off${
          Math.abs(lowest.gap) === 1 ? '' : 's'
        } against their pattern`,
        root_cause: `Compared with the fixed weekly-off pattern, ${nameOf(
          lowest.id,
        )} has ${lowest.actual} instead of ${lowest.expected} days off, while ${nameOf(
          highest.id,
        )} has ${highest.actual} of ${highest.expected}.`,
        impact: `${spread} day${spread === 1 ? '' : 's'} of difference across the team is visible as uneven treatment even when daily headcount is correct.`,
        impact_chain: [
          {
            kind: 'employee',
            id: lowest.id,
            label: `${nameOf(lowest.id)} (${lowest.actual}/${lowest.expected})`,
          },
          {
            kind: 'employee',
            id: highest.id,
            label: `${nameOf(highest.id)} (${highest.actual}/${highest.expected})`,
          },
        ],
        detail: `${nameOf(lowest.id)} has ${lowest.actual} weekly offs where their pattern implies ${lowest.expected}; ${nameOf(
          highest.id,
        )} has ${highest.actual} of ${highest.expected}. The difference comes from overridden weekly offs, leave or the employment window — grant a comp off or restore the pattern.`,
        suggestions: [],
      });
    }
  }

  // ---- 13. Absences that cross the selected month ---------------------------------
  for (const request of data.timeOff) {
    if (request.status !== 'APPROVED') continue;
    const crossesStart = request.start_date < monthStart && request.end_date >= monthStart;
    const crossesEnd = request.start_date <= monthEnd && request.end_date > monthEnd;
    if (!crossesStart && !crossesEnd) continue;
    const employee = employeeById.get(request.employee_id);
    push({
      code: 'MONTH_BOUNDARY',
      severity: 'info',
      date: crossesStart ? monthStart : monthEnd,
      brand_id: null,
      process_id: null,
      employee_id: request.employee_id,
      title: `${employee?.name ?? request.employee_id}'s absence crosses the month boundary`,
      root_cause: `The ${request.type.toLowerCase().replace('_', ' ')} runs ${shortDate(
        request.start_date,
      )}–${shortDate(request.end_date)}, outside ${month}.`,
      impact: `The visible days in ${month} are blocked, and the adjacent month must be generated separately with the same window applied.`,
      detail: `${shortDate(request.start_date)}–${shortDate(
        request.end_date,
      )} overlaps ${month}. Month views are generated independently, so this is surfaced to stop a boundary day looking unexplained.`,
      suggestions: [],
    });
  }

  // ---- 14. Mid-month calendar changes ---------------------------------------------
  for (const brand of data.brands) {
    const changes = ruleChangesInMonth(brand, month);
    for (const change of changes) {
      const processes = data.processes.filter((p) => p.brand_id === brand.id);
      const beforeBrand: Brand = {
        ...brand,
        rule_changes: (brand.rule_changes ?? []).filter(
          (c) => c.from_date < change.from_date,
        ),
      };
      let opened = 0;
      let closed = 0;
      for (const process of processes) {
        for (const date of monthDays) {
          const after = resolveProcessDay(brand, process, date, data.holidays).operating;
          const before = resolveProcessDay(beforeBrand, process, date, data.holidays).operating;
          if (after && !before) opened += 1;
          if (!after && before) closed += 1;
        }
      }
      push({
        code: 'MID_MONTH_RULE_CHANGE',
        severity: 'info',
        date: change.from_date,
        brand_id: brand.id,
        process_id: null,
        employee_id: null,
        title: `${brand.name} calendar changes on ${shortDate(change.from_date)}`,
        root_cause: `The brand moves from ${RULE_LABEL[brand.operating_rule]} to ${
          RULE_LABEL[change.operating_rule]
        } from ${shortDate(change.from_date)}.`,
        impact: `${opened} process-day${opened === 1 ? '' : 's'} open up and ${closed} close in this month, so floors change part-way through.`,
        detail: `${opened} newly operating process-day${opened === 1 ? '' : 's'} and ${closed} newly closed in ${month}. The roster applies the dated rule day by day; earlier days keep the old calendar.${
          change.note ? ` Note: ${change.note}` : ''
        }`,
        suggestions: [],
      });
    }
  }

  return conflicts.sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rank !== 0) return rank;
    const dateA = a.date ?? '9999-99-99';
    const dateB = b.date ?? '9999-99-99';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.brand_id ?? '').localeCompare(b.brand_id ?? '');
  });
}

function dayBefore(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function conflictCounts(conflicts: Conflict[]): Record<Severity, number> {
  const tally: Record<Severity, number> = { blocker: 0, critical: 0, warning: 0, info: 0 };
  for (const conflict of conflicts) tally[conflict.severity] += 1;
  return tally;
}
