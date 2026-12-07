/**
 * Rota Desk domain model.
 *
 * Everything the planner can change lives in AppData; a roster is never stored
 * as a hand-edited grid, it is derived from AppData (plus explicit overrides)
 * by the scheduler. That is what makes "regenerate after an edit" free.
 */

export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
  SAT: 'Sat',
  SUN: 'Sun',
};

export type OperatingRule =
  | '365_DAYS'
  | 'DAILY_EXCEPT_HOLIDAYS'
  | 'MON_TO_SAT_EXCEPT_HOLIDAYS';

export const RULE_LABEL: Record<OperatingRule, string> = {
  '365_DAYS': 'Every day of the year',
  'DAILY_EXCEPT_HOLIDAYS': 'Daily, except public holidays',
  'MON_TO_SAT_EXCEPT_HOLIDAYS': 'Mon–Sat, except public holidays',
};

export interface Pod {
  id: string;
  name: string;
  lead_employee_id: string | null;
}

export interface EmployeePreferences {
  /** Soft constraint only: used to explain discomfort, never to block coverage. */
  preferred_off_days: Weekday[];
  notes: string;
}

export interface Employee {
  id: string;
  name: string;
  pod_id: string;
  role: string;
  /** Hard constraint: the employee does not work on these weekdays. */
  default_weekly_offs: Weekday[];
  preferences: EmployeePreferences;
  status: 'ACTIVE' | 'INACTIVE';
  /**
   * Effective dates, both optional. A mid-month joiner is not rostered before
   * `joined_on`; a leaver is not rostered after `left_on`. Without these the
   * roster would silently staff someone who is not on payroll yet.
   */
  joined_on?: string | null;
  left_on?: string | null;
}

/** A dated brand calendar change, e.g. extended festive trading from 20 Dec. */
export interface BrandRuleChange {
  id: string;
  from_date: string;
  operating_rule: OperatingRule;
  note?: string;
}

export interface Brand {
  id: string;
  name: string;
  operating_rule: OperatingRule;
  /** Owning pod; also the pool used when suggesting cover. */
  pod_id: string;
  code: string;
  /**
   * Mid-month rule changes. The effective rule on a date is the latest change
   * whose `from_date` is on or before that date, else `operating_rule`.
   */
  rule_changes?: BrandRuleChange[];
}

export interface Process {
  id: string;
  brand_id: string;
  name: string;
  /** null = inherit the brand's operating rule. */
  operating_rule_override: OperatingRule | null;
  min_headcount_default: number;
  /**
   * Day-specific staffing floor. Keys may be an ISO date ("2026-12-25") or a
   * weekday ("SAT"); a date key wins over a weekday key, which wins over the
   * process default.
   */
  day_specific_min_headcount: Record<string, number>;
}

export interface Assignment {
  id: string;
  employee_id: string;
  brand_id: string;
  process_id: string;
  /** Primary owners are the first choice in the scheduler. */
  is_primary_owner: boolean;
}

export type TimeOffType = 'PLANNED_LEAVE' | 'COMP_OFF' | 'UNAVAILABLE';

export const TIME_OFF_LABEL: Record<TimeOffType, string> = {
  PLANNED_LEAVE: 'Planned leave',
  COMP_OFF: 'Comp off',
  UNAVAILABLE: 'Unavailable',
};

export type TimeOffStatus = 'APPROVED' | 'PENDING';

export interface TimeOffEntry {
  id: string;
  employee_id: string;
  type: TimeOffType;
  start_date: string;
  end_date: string;
  status: TimeOffStatus;
  note: string;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  /** Empty array = applies to every brand. */
  applies_to_brand_ids: string[];
}

/**
 * A manager's manual decision for one employee on one date. Overrides are
 * re-applied every time the roster is regenerated, so hand edits survive data
 * changes instead of being silently overwritten.
 */
export interface RosterOverride {
  id: string;
  date: string;
  employee_id: string;
  /**
   * WORK_ON_OFF is the explicit weekly-off override: a recorded manager decision
   * that trades a rest day for coverage. Approved leave is still a hard block.
   */
  kind: 'ASSIGN_BRAND' | 'FORCE_OFF' | 'WORK_ON_OFF';
  brand_id?: string;
  process_id?: string;
  note?: string;
}

/**
 * A frozen copy of a roster the manager published. Publishing does not change
 * the derived roster; it records what was signed off so later edits can be
 * reported as post-publish deltas instead of silently changing the plan.
 */
export interface PublishedRoster {
  month: string;
  published_at: string;
  entries: RosterEntry[];
  coverage_rate: number;
  blocker_count: number;
  critical_count: number;
}

export interface AppData {
  version: number;
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  assignments: Assignment[];
  timeOff: TimeOffEntry[];
  holidays: Holiday[];
  overrides: RosterOverride[];
  published?: PublishedRoster[];
}

export type EntryState =
  | 'WORKING'
  | 'WEEKLY_OFF'
  | 'HOLIDAY_OFF'
  | 'LEAVE'
  | 'COMP_OFF'
  | 'UNAVAILABLE'
  | 'MANUAL_OFF'
  | 'STANDBY'
  | 'NOT_STARTED'
  | 'OFFBOARDED';

export const STATE_LABEL: Record<EntryState, string> = {
  WORKING: 'Working',
  WEEKLY_OFF: 'Weekly off',
  HOLIDAY_OFF: 'Holiday',
  LEAVE: 'Planned leave',
  COMP_OFF: 'Comp off',
  UNAVAILABLE: 'Unavailable',
  MANUAL_OFF: 'Off (manager)',
  STANDBY: 'Available, unassigned',
  NOT_STARTED: 'Not started yet',
  OFFBOARDED: 'Left the company',
};

/** Compact matrix codes: the vocabulary an ops team actually reads. */
export const STATE_CODE: Record<EntryState, string> = {
  WORKING: 'W',
  WEEKLY_OFF: 'WO',
  HOLIDAY_OFF: 'PH',
  LEAVE: 'L',
  COMP_OFF: 'CO',
  UNAVAILABLE: 'UA',
  MANUAL_OFF: 'MO',
  STANDBY: '·',
  NOT_STARTED: 'NS',
  OFFBOARDED: 'OF',
};

export interface RosterEntry {
  date: string;
  employee_id: string;
  state: EntryState;
  brand_id: string | null;
  /** Processes this employee is covering for that brand that day. */
  process_ids: string[];
  /** Set when the engine pulled this person off another brand to plug a gap. */
  pulled_from?: string | null;
  note?: string;
}

export interface CoverageCell {
  date: string;
  brand_id: string;
  process_id: string;
  operating: boolean;
  /** Why the process was closed, when it was. */
  closed_reason: string | null;
  required: number;
  assigned: number;
  employee_ids: string[];
  primary_available: boolean;
}

export type ConflictCode =
  | 'COVERAGE_GAP'
  | 'NO_ASSIGNMENTS'
  | 'WORKING_ON_LEAVE'
  | 'SINGLE_POINT_OF_FAILURE'
  | 'WEEKLY_OFF_RISK'
  | 'MULTI_BRAND_IMPACT'
  | 'OVERLAP'
  | 'INCOMPATIBLE_ASSIGNMENT'
  | 'PREFERENCE_VIOLATION'
  | 'PENDING_TIME_OFF'
  | 'COVERED_BY_BACKUP'
  | 'CONSECUTIVE_DAYS'
  | 'WEEKLY_OFF_FAIRNESS'
  | 'MONTH_BOUNDARY'
  | 'MID_MONTH_RULE_CHANGE'
  | 'COMP_OFF_BALANCE';

/**
 * blocker  — a hard rule is broken (uncovered floor, no staff, double booking).
 * critical — someone is rostered against a hard, approved absence.
 * warning  — coverage holds but the plan is fragile, unfair or tiring.
 * info     — something the engine did that the manager should know about.
 */
export type Severity = 'blocker' | 'critical' | 'warning' | 'info';

export const SEVERITY_LABEL: Record<Severity, string> = {
  blocker: 'blocker',
  critical: 'critical',
  warning: 'warning',
  info: 'info',
};

export const SEVERITY_RANK: Record<Severity, number> = {
  blocker: 0,
  critical: 1,
  warning: 2,
  info: 3,
};

export const CONFLICT_LABEL: Record<ConflictCode, string> = {
  COVERAGE_GAP: 'Coverage gap',
  NO_ASSIGNMENTS: 'No assigned staff',
  WORKING_ON_LEAVE: 'Rostered during approved absence',
  SINGLE_POINT_OF_FAILURE: 'Single point of failure',
  WEEKLY_OFF_RISK: 'Weekly off vs operating day',
  MULTI_BRAND_IMPACT: 'Multi-brand impact',
  OVERLAP: 'Double booking',
  INCOMPATIBLE_ASSIGNMENT: 'Untrained on assigned brand',
  PREFERENCE_VIOLATION: 'Preference not met',
  PENDING_TIME_OFF: 'Pending leave overlaps roster',
  COVERED_BY_BACKUP: 'Covered by backup',
  CONSECUTIVE_DAYS: 'Long working run',
  WEEKLY_OFF_FAIRNESS: 'Weekly-off imbalance',
  MONTH_BOUNDARY: 'Leave crosses the month boundary',
  MID_MONTH_RULE_CHANGE: 'Calendar changed mid-month',
  COMP_OFF_BALANCE: 'Comp-off owed or lapsing',
};

export interface CoverSuggestion {
  employee_id: string;
  reason: string;
  /** True when the candidate would have to drop another brand that day. */
  would_release_brand_id?: string;
  /** Deterministic eligibility score (higher is better). */
  score?: number;
  /** Why the score is what it is, in planner language. */
  score_parts?: string[];
}

/** Structured coordinates for filtering, exports and deep links. */
export interface ConflictScope {
  date: string | null;
  pod_id: string | null;
  brand_id: string | null;
  process_id: string | null;
  employee_id: string | null;
}

export interface ImpactLink {
  kind: 'brand' | 'process' | 'employee';
  id: string;
  label: string;
}

export interface Conflict {
  id: string;
  code: ConflictCode;
  severity: Severity;
  date: string | null;
  brand_id: string | null;
  process_id: string | null;
  employee_id: string | null;
  scope: ConflictScope;
  title: string;
  /** What is missing or broken, factually. */
  root_cause: string;
  /** What else is affected if this is left alone or "fixed" the obvious way. */
  impact: string | null;
  impact_chain: ImpactLink[];
  detail: string;
  suggestions: CoverSuggestion[];
  /**
   * Every entity the flag points at (employee, brand, process and any impact
   * chain nodes). Lets a view answer "what else does this touch?" without
   * re-deriving ids from the prose.
   */
  affectedIds: string[];
}

/** One employee-day that differs between the published plan and today's plan. */
export interface RosterDiffRow {
  date: string;
  employee_id: string;
  before_state: EntryState | null;
  after_state: EntryState | null;
  before_brand_id: string | null;
  after_brand_id: string | null;
  change: 'ADDED' | 'REMOVED' | 'BRAND_CHANGED' | 'STATE_CHANGED';
  cause: string;
}

export interface RosterStats {
  employee_count: number;
  active_employee_count: number;
  brand_count: number;
  process_count: number;
  operating_slots: number;
  filled_slots: number;
  coverage_rate: number;
  working_days: number;
  weekly_off_days: number;
  leave_days: number;
  comp_off_days: number;
  holiday_days: number;
  standby_days: number;
  blocker_count: number;
  critical_count: number;
  warning_count: number;
  info_count: number;
  /** Operating process-days with fewer people than the floor. */
  uncovered_process_days: number;
  /** Spread of weekly offs against each person's own pattern, not raw counts. */
  fairness_spread: number;
  /** Longest run of consecutive working days in the month. */
  max_consecutive_days: number;
}

export interface Roster {
  month: string;
  generated_at: string;
  entries: RosterEntry[];
  coverage: CoverageCell[];
  conflicts: Conflict[];
  stats: RosterStats;
}

export interface RosterIndex {
  entry: Map<string, RosterEntry>;
  coverage: Map<string, CoverageCell>;
  /** employeeId -> date -> processes */
  byEmployee: Map<string, Map<string, RosterEntry>>;
}
