import type { AppData, CoverSuggestion, Roster, RosterEntry } from '../types';
import { resolveProcessDay } from './calendar';

/**
 * One concrete hole in the plan: a process on a date that is below its floor.
 * A COVERAGE_GAP conflict carries the same coordinates, so the UI button, the
 * audit script and any future importer can all ask the engine the same question.
 */
export interface CoverageGap {
  date: string;
  brand_id: string;
  process_id: string;
  required?: number;
  assigned?: number;
}

/** The parts of a generated roster this finder needs. */
export type RosterSource = Pick<Roster, 'entries' | 'coverage'>;

function previousDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/**
 * People who could plug one gap, best first.
 *
 * Pure: it reads rules, assignments and the roster it is given, and returns a
 * ranked list without mutating anything. Filtering is hard-first — anyone on
 * approved leave, comp off, unavailable, not yet joined, already off, or
 * already covering another brand that would then fall short is excluded or
 * demoted, never silently proposed. Training and pod fit only decide the order.
 */
export function findReplacementCandidates(
  gap: CoverageGap,
  state: AppData,
  roster: RosterSource,
): CoverSuggestion[] {
  const brand = state.brands.find((b) => b.id === gap.brand_id);
  const process = state.processes.find((p) => p.id === gap.process_id);
  if (!brand || !process) return [];

  const brandById = new Map(state.brands.map((b) => [b.id, b]));
  const entryAt = new Map<string, RosterEntry>();
  for (const entry of roster.entries) entryAt.set(`${entry.employee_id}|${entry.date}`, entry);

  const assignmentsByProcess = new Map<string, string[]>();
  for (const assignment of state.assignments) {
    const list = assignmentsByProcess.get(assignment.process_id) ?? [];
    if (!list.includes(assignment.employee_id)) list.push(assignment.employee_id);
    assignmentsByProcess.set(assignment.process_id, list);
  }

  const brandName = (id: string | null) => (id ? brandById.get(id)?.name ?? id : 'another brand');

  /** Would the brand this person currently holds still meet its floors without them? */
  const brandStaysCovered = (date: string, brandId: string, excludeId: string): boolean => {
    const source = brandById.get(brandId);
    if (!source) return false;
    for (const candidateProcess of state.processes.filter((p) => p.brand_id === brandId)) {
      const resolution = resolveProcessDay(source, candidateProcess, date, state.holidays);
      if (!resolution.operating) continue;
      let count = 0;
      for (const employeeId of assignmentsByProcess.get(candidateProcess.id) ?? []) {
        if (employeeId === excludeId) continue;
        const entry = entryAt.get(`${employeeId}|${date}`);
        if (entry?.state === 'WORKING' && entry.brand_id === brandId) count += 1;
      }
      if (count < resolution.required) return false;
    }
    return true;
  };

  /** Consecutive working days ending on `date`, used only as a fairness nudge. */
  const runEndingOn = (employeeId: string, date: string): number => {
    let run = 0;
    let cursor = date;
    for (let guard = 0; guard < 31; guard += 1) {
      const entry = entryAt.get(`${employeeId}|${cursor}`);
      if (!entry || entry.state !== 'WORKING') break;
      run += 1;
      cursor = previousDay(cursor);
    }
    return run;
  };

  const scored: Array<CoverSuggestion & { score: number }> = [];

  for (const employee of state.employees) {
    if (employee.status !== 'ACTIVE') continue;
    if (employee.joined_on && gap.date < employee.joined_on) continue;
    if (employee.left_on && gap.date > employee.left_on) continue;

    const entry = entryAt.get(`${employee.id}|${gap.date}`);
    if (!entry) continue;
    if (entry.state !== 'WORKING' && entry.state !== 'STANDBY') continue;

    const onProcess = (assignmentsByProcess.get(process.id) ?? []).includes(employee.id);
    const onBrand = state.assignments.some(
      (a) => a.employee_id === employee.id && a.brand_id === brand.id,
    );
    const samePod = employee.pod_id === brand.pod_id;
    const reliefPool = employee.pod_id === 'pod-juniper';

    if (entry.state === 'WORKING') {
      // Already covering this brand: they are on the cell, not a replacement.
      if (!entry.brand_id || entry.brand_id === brand.id) continue;
      // Moving them is only offered when the brand they leave stays above its floors.
      if (!brandStaysCovered(gap.date, entry.brand_id, employee.id)) continue;
      const run = runEndingOn(employee.id, previousDay(gap.date));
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

    const run = runEndingOn(employee.id, previousDay(gap.date));
    const parts: string[] = [];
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
}
