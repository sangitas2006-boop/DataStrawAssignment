/**
 * The engine's public surface.
 *
 * Everything here is a pure function of (state, month): the React layer only
 * calls these, so generation and validation can be exercised without a browser.
 */
import type { AppData, Conflict, Roster } from '../types';
import { generateRoster } from './scheduler';
import { validateRoster as detectConflicts } from './validator';
import { findReplacementCandidates } from './replacements';

export type { CoverageGap, RosterSource } from './replacements';
export { findReplacementCandidates };

/**
 * Build every employee-day for a month from rules, leaves, comp offs,
 * unavailability, weekly offs, pins and process headcount floors.
 */
export function generateMonthlyRoster(month: string, state: AppData): Roster {
  return generateRoster(state, month);
}

/**
 * Re-check an existing roster against current state and return structured
 * conflicts. Used for live revalidation after an edit, and by the audit script
 * to prove the stored conflicts match a fresh pass.
 */
export function validateRoster(roster: Roster, state: AppData): Conflict[] {
  return detectConflicts(state, roster.month, roster.entries, roster.coverage);
}
