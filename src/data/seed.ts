import type {
  AppData,
  Assignment,
  Brand,
  Employee,
  Holiday,
  OperatingRule,
  Pod,
  Process,
  RosterOverride,
  TimeOffEntry,
  Weekday,
} from '../types';

/**
 * Fictional sample operation. 33 people, 5 pods, 12 brands, 26 processes.
 * Names, brands and leaves are invented; nothing here is client data.
 *
 * Staffing shape (deliberate, so the assessment cases are all reachable):
 *  - 9 of 12 brands are single-resource (one person carries every process)
 *  - Wildroot, Ibex and Vaya are split across 2–3 people; Vaya's CS process is
 *    shared by two people with a higher weekday floor.
 *  - 6 people carry relief/backup assignments so weekly offs on operating days
 *    are covered by design rather than by accident.
 *  - Devika Rao (Wildroot CS) and her relief Meghna Iyer are both on planned
 *    leave 14–16 Dec 2026, which produces three genuine critical gaps.
 */

const PODS: Pod[] = [
  { id: 'pod-meridian', name: 'Meridian', lead_employee_id: 'e01' },
  { id: 'pod-lantern', name: 'Lantern', lead_employee_id: 'e08' },
  { id: 'pod-cobalt', name: 'Cobalt', lead_employee_id: 'e15' },
  { id: 'pod-vela', name: 'Vela', lead_employee_id: 'e22' },
  { id: 'pod-juniper', name: 'Juniper (relief pool)', lead_employee_id: 'e29' },
];

interface BrandSeed {
  id: string;
  name: string;
  code: string;
  operating_rule: OperatingRule;
  pod_id: string;
  /** Optional dated rule change, so mid-month calendar shifts are demoable. */
  change?: { from_date: string; operating_rule: OperatingRule; note?: string };
}

const BRAND_SEED: BrandSeed[] = [
  { id: 'br-marigold', name: 'Marigold & Co', code: 'MAR', operating_rule: 'DAILY_EXCEPT_HOLIDAYS', pod_id: 'pod-meridian' },
  {
    id: 'br-kettle',
    name: 'Kettle Black',
    code: 'KBL',
    operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS',
    pod_id: 'pod-meridian',
    change: {
      from_date: '2026-12-20',
      operating_rule: '365_DAYS',
      note: 'Extended festive trading through the founders-day weekend.',
    },
  },
  { id: 'br-ibex', name: 'Ibex Athletics', code: 'IBX', operating_rule: '365_DAYS', pod_id: 'pod-meridian' },
  { id: 'br-wildroot', name: 'Wildroot', code: 'WLD', operating_rule: '365_DAYS', pod_id: 'pod-lantern' },
  { id: 'br-terra', name: 'Terra Nine', code: 'TRN', operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS', pod_id: 'pod-lantern' },
  { id: 'br-copper', name: 'Copper Kettle', code: 'CKT', operating_rule: 'DAILY_EXCEPT_HOLIDAYS', pod_id: 'pod-lantern' },
  { id: 'br-sable', name: 'Sable Lane', code: 'SBL', operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS', pod_id: 'pod-cobalt' },
  { id: 'br-halcyon', name: 'Halcyon Home', code: 'HAL', operating_rule: 'DAILY_EXCEPT_HOLIDAYS', pod_id: 'pod-cobalt' },
  { id: 'br-loom', name: 'Loomcraft', code: 'LMC', operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS', pod_id: 'pod-cobalt' },
  { id: 'br-northbeam', name: 'Northbeam Supply', code: 'NBS', operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS', pod_id: 'pod-vela' },
  { id: 'br-saffron', name: 'Saffron Robe', code: 'SFR', operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS', pod_id: 'pod-vela' },
  { id: 'br-vaya', name: 'Vaya Skin', code: 'VAY', operating_rule: '365_DAYS', pod_id: 'pod-vela' },
];

/** Overrides only where a process genuinely differs from its brand. */
const PROCESS_OVERRIDES: Record<string, OperatingRule> = {
  'pr-wildroot-ndr': 'MON_TO_SAT_EXCEPT_HOLIDAYS',
  'pr-vaya-acc': 'DAILY_EXCEPT_HOLIDAYS',
};

interface ProcessSeed {
  id: string;
  brand_id: string;
  name: string;
  min: number;
  /** Weekday-keyed floor overrides. */
  day?: Partial<Record<Weekday, number>>;
  /** ISO-date-keyed floor overrides (promotions, launches). */
  dates?: Record<string, number>;
}

const PROCESS_SEED: ProcessSeed[] = [
  { id: 'pr-marigold-cs', brand_id: 'br-marigold', name: 'Customer Service', min: 1 },
  { id: 'pr-marigold-acc', brand_id: 'br-marigold', name: 'Account Management', min: 1 },
  { id: 'pr-kettle-cs', brand_id: 'br-kettle', name: 'Customer Service', min: 1 },
  { id: 'pr-kettle-acc', brand_id: 'br-kettle', name: 'Account Management', min: 1 },
  { id: 'pr-ibex-cs', brand_id: 'br-ibex', name: 'Customer Service', min: 1 },
  { id: 'pr-ibex-acc', brand_id: 'br-ibex', name: 'Account Management', min: 1 },
  { id: 'pr-wildroot-cs', brand_id: 'br-wildroot', name: 'Customer Service', min: 1 },
  { id: 'pr-wildroot-acc', brand_id: 'br-wildroot', name: 'Account Management', min: 1 },
  { id: 'pr-wildroot-ndr', brand_id: 'br-wildroot', name: 'NDR Desk', min: 1 },
  { id: 'pr-terra-cs', brand_id: 'br-terra', name: 'Customer Service', min: 1 },
  { id: 'pr-terra-acc', brand_id: 'br-terra', name: 'Account Management', min: 1 },
  { id: 'pr-copper-cs', brand_id: 'br-copper', name: 'Customer Service', min: 1 },
  { id: 'pr-copper-acc', brand_id: 'br-copper', name: 'Account Management', min: 1 },
  { id: 'pr-sable-cs', brand_id: 'br-sable', name: 'Customer Service', min: 1 },
  { id: 'pr-sable-ndr', brand_id: 'br-sable', name: 'NDR Desk', min: 1 },
  { id: 'pr-halcyon-cs', brand_id: 'br-halcyon', name: 'Customer Service', min: 1 },
  { id: 'pr-halcyon-acc', brand_id: 'br-halcyon', name: 'Account Management', min: 1 },
  { id: 'pr-loom-cs', brand_id: 'br-loom', name: 'Customer Service', min: 1 },
  { id: 'pr-loom-acc', brand_id: 'br-loom', name: 'Account Management', min: 1 },
  { id: 'pr-northbeam-acc', brand_id: 'br-northbeam', name: 'Account Management', min: 1 },
  { id: 'pr-northbeam-ndr', brand_id: 'br-northbeam', name: 'NDR Desk', min: 1 },
  { id: 'pr-saffron-cs', brand_id: 'br-saffron', name: 'Customer Service', min: 1 },
  { id: 'pr-saffron-acc', brand_id: 'br-saffron', name: 'Account Management', min: 1 },
  { id: 'pr-vaya-cs', brand_id: 'br-vaya', name: 'Customer Service', min: 1, day: { MON: 2, TUE: 2, FRI: 2 } },
  { id: 'pr-vaya-acc', brand_id: 'br-vaya', name: 'Account Management', min: 1 },
  { id: 'pr-vaya-retention', brand_id: 'br-vaya', name: 'Retention', min: 1, dates: { '2026-12-31': 2 } },
];

interface EmployeeSeed {
  id: string;
  name: string;
  pod_id: string;
  role: string;
  offs: Weekday[];
  prefs: Weekday[];
}

const EMPLOYEE_SEED: EmployeeSeed[] = [
  { id: 'e01', name: 'Rhea Kapoor', pod_id: 'pod-meridian', role: 'Pod lead · Marigold', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e02', name: 'Ananya Deshmukh', pod_id: 'pod-meridian', role: 'Brand executive · Kettle Black', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e03', name: 'Kabir Menon', pod_id: 'pod-meridian', role: 'Brand executive · Ibex CS', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e04', name: 'Nikita Shetty', pod_id: 'pod-meridian', role: 'Brand executive · Ibex ACC', offs: ['WED'], prefs: ['WED'] },
  { id: 'e05', name: 'Farhan Ali', pod_id: 'pod-meridian', role: 'Senior associate · Marigold relief', offs: ['SAT'], prefs: ['SUN'] },
  { id: 'e06', name: 'Tanvi Bhatt', pod_id: 'pod-meridian', role: 'Associate · Kettle Black', offs: ['WED'], prefs: ['SUN'] },
  { id: 'e07', name: 'Rohan Verma', pod_id: 'pod-meridian', role: 'Relief associate', offs: ['TUE'], prefs: ['TUE'] },
  { id: 'e08', name: 'Imran Qureshi', pod_id: 'pod-lantern', role: 'Pod lead · Terra Nine', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e09', name: 'Devika Rao', pod_id: 'pod-lantern', role: 'Brand executive · Wildroot CS', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e10', name: 'Aditya Kulkarni', pod_id: 'pod-lantern', role: 'Brand executive · Wildroot ACC', offs: ['MON'], prefs: ['SUN'] },
  { id: 'e11', name: 'Sneha Pillai', pod_id: 'pod-lantern', role: 'Brand executive · Wildroot NDR', offs: ['WED'], prefs: ['WED'] },
  { id: 'e12', name: 'Vaibhav Joshi', pod_id: 'pod-lantern', role: 'Associate · Terra Nine', offs: ['WED'], prefs: ['WED'] },
  { id: 'e13', name: 'Ishita Mukherjee', pod_id: 'pod-lantern', role: 'Brand executive · Copper Kettle', offs: ['THU'], prefs: ['THU'] },
  { id: 'e14', name: 'Karan Malhotra', pod_id: 'pod-lantern', role: 'Associate · Ibex relief', offs: ['SAT'], prefs: ['SAT'] },
  { id: 'e15', name: 'Srinidhi Rao', pod_id: 'pod-cobalt', role: 'Pod lead · Sable Lane', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e16', name: 'Neha Ranganathan', pod_id: 'pod-cobalt', role: 'Associate · Sable Lane', offs: ['TUE'], prefs: ['TUE'] },
  { id: 'e17', name: 'Arvind Subramanian', pod_id: 'pod-cobalt', role: 'Brand executive · Halcyon Home', offs: ['MON'], prefs: ['MON'] },
  { id: 'e18', name: 'Pooja Nair', pod_id: 'pod-cobalt', role: 'Associate · Halcyon Home', offs: ['THU'], prefs: ['SUN'] },
  { id: 'e19', name: 'Manav Trivedi', pod_id: 'pod-cobalt', role: 'Brand executive · Loomcraft', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e20', name: 'Divya Krishnan', pod_id: 'pod-cobalt', role: 'Associate · Loomcraft', offs: ['THU'], prefs: ['THU'] },
  { id: 'e21', name: 'Saurabh Patel', pod_id: 'pod-cobalt', role: 'Relief associate', offs: ['FRI'], prefs: ['FRI'] },
  { id: 'e22', name: 'Arjun Pillai', pod_id: 'pod-vela', role: 'Pod lead · Northbeam Supply', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e23', name: 'Ritika Saxena', pod_id: 'pod-vela', role: 'Associate · Northbeam Supply', offs: ['SUN'], prefs: ['SAT'] },
  { id: 'e24', name: 'Harsh Vardhan', pod_id: 'pod-vela', role: 'Brand executive · Saffron Robe', offs: ['MON'], prefs: ['MON'] },
  { id: 'e25', name: 'Lakshmi Iyer', pod_id: 'pod-vela', role: 'Associate · Saffron Robe', offs: ['WED'], prefs: ['WED'] },
  { id: 'e26', name: 'Siddharth Bose', pod_id: 'pod-vela', role: 'Brand executive · Vaya CS', offs: ['WED'], prefs: ['SUN'] },
  { id: 'e27', name: 'Ayesha Khan', pod_id: 'pod-vela', role: 'Brand executive · Vaya CS', offs: ['THU'], prefs: ['THU'] },
  { id: 'e28', name: 'Yash Choudhary', pod_id: 'pod-vela', role: 'Brand executive · Vaya ACC', offs: ['FRI'], prefs: ['FRI'] },
  { id: 'e29', name: 'Meghna Iyer', pod_id: 'pod-juniper', role: 'Relief lead', offs: ['SAT'], prefs: ['SAT'] },
  { id: 'e30', name: 'Pranav Reddy', pod_id: 'pod-juniper', role: 'Relief associate', offs: ['MON'], prefs: ['SUN'] },
  { id: 'e31', name: 'Zoya Sheikh', pod_id: 'pod-juniper', role: 'Relief associate', offs: ['SUN'], prefs: ['SUN'] },
  { id: 'e32', name: 'Vivek Raman', pod_id: 'pod-juniper', role: 'Relief associate', offs: ['TUE'], prefs: ['TUE'] },
];

/** Additions after the original 32, to exercise mid-month employment changes. */
const LATE_JOINER: EmployeeSeed = {
  id: 'e33',
  name: 'Nandini Verma',
  pod_id: 'pod-juniper',
  role: 'Relief associate · joined mid-month',
  offs: ['SAT'],
  prefs: ['SAT'],
};

interface AssignmentSeed {
  id: string;
  employee_id: string;
  process_id: string;
  primary: boolean;
}

const ASSIGNMENT_SEED: AssignmentSeed[] = [
  // Single-resource brands: the owner carries every process.
  { id: 'a01', employee_id: 'e01', process_id: 'pr-marigold-cs', primary: true },
  { id: 'a02', employee_id: 'e01', process_id: 'pr-marigold-acc', primary: true },
  { id: 'a03', employee_id: 'e05', process_id: 'pr-marigold-cs', primary: false },

  { id: 'a04', employee_id: 'e02', process_id: 'pr-kettle-cs', primary: true },
  { id: 'a05', employee_id: 'e02', process_id: 'pr-kettle-acc', primary: true },
  { id: 'a06', employee_id: 'e06', process_id: 'pr-kettle-acc', primary: false },

  { id: 'a07', employee_id: 'e03', process_id: 'pr-ibex-cs', primary: true },
  { id: 'a08', employee_id: 'e04', process_id: 'pr-ibex-acc', primary: true },
  { id: 'a09', employee_id: 'e14', process_id: 'pr-ibex-cs', primary: false },
  { id: 'a10', employee_id: 'e32', process_id: 'pr-ibex-acc', primary: false },

  { id: 'a11', employee_id: 'e09', process_id: 'pr-wildroot-cs', primary: true },
  { id: 'a12', employee_id: 'e10', process_id: 'pr-wildroot-acc', primary: true },
  { id: 'a13', employee_id: 'e11', process_id: 'pr-wildroot-ndr', primary: true },
  { id: 'a14', employee_id: 'e29', process_id: 'pr-wildroot-cs', primary: false },
  { id: 'a15', employee_id: 'e31', process_id: 'pr-wildroot-acc', primary: false },
  { id: 'a16', employee_id: 'e30', process_id: 'pr-wildroot-ndr', primary: false },

  { id: 'a17', employee_id: 'e08', process_id: 'pr-terra-cs', primary: true },
  { id: 'a18', employee_id: 'e08', process_id: 'pr-terra-acc', primary: true },
  { id: 'a19', employee_id: 'e12', process_id: 'pr-terra-acc', primary: false },

  { id: 'a20', employee_id: 'e13', process_id: 'pr-copper-cs', primary: true },
  { id: 'a21', employee_id: 'e13', process_id: 'pr-copper-acc', primary: true },
  { id: 'a22', employee_id: 'e07', process_id: 'pr-copper-cs', primary: false },
  { id: 'a23', employee_id: 'e07', process_id: 'pr-copper-acc', primary: false },

  { id: 'a24', employee_id: 'e15', process_id: 'pr-sable-cs', primary: true },
  { id: 'a25', employee_id: 'e15', process_id: 'pr-sable-ndr', primary: true },
  { id: 'a26', employee_id: 'e16', process_id: 'pr-sable-ndr', primary: false },

  { id: 'a27', employee_id: 'e17', process_id: 'pr-halcyon-cs', primary: true },
  { id: 'a28', employee_id: 'e17', process_id: 'pr-halcyon-acc', primary: true },
  { id: 'a29', employee_id: 'e18', process_id: 'pr-halcyon-acc', primary: false },

  { id: 'a30', employee_id: 'e19', process_id: 'pr-loom-cs', primary: true },
  { id: 'a31', employee_id: 'e19', process_id: 'pr-loom-acc', primary: true },
  { id: 'a32', employee_id: 'e20', process_id: 'pr-loom-acc', primary: false },

  { id: 'a33', employee_id: 'e22', process_id: 'pr-northbeam-acc', primary: true },
  { id: 'a34', employee_id: 'e22', process_id: 'pr-northbeam-ndr', primary: true },
  { id: 'a35', employee_id: 'e23', process_id: 'pr-northbeam-ndr', primary: false },

  { id: 'a36', employee_id: 'e24', process_id: 'pr-saffron-cs', primary: true },
  { id: 'a37', employee_id: 'e24', process_id: 'pr-saffron-acc', primary: true },
  { id: 'a38', employee_id: 'e25', process_id: 'pr-saffron-acc', primary: false },

  { id: 'a39', employee_id: 'e26', process_id: 'pr-vaya-cs', primary: true },
  { id: 'a40', employee_id: 'e27', process_id: 'pr-vaya-cs', primary: true },
  { id: 'a41', employee_id: 'e28', process_id: 'pr-vaya-acc', primary: true },
  { id: 'a42', employee_id: 'e30', process_id: 'pr-vaya-acc', primary: false },
  { id: 'a43', employee_id: 'e28', process_id: 'pr-vaya-retention', primary: true },
  { id: 'a44', employee_id: 'e21', process_id: 'pr-vaya-cs', primary: false },

  // Second pair of hands on the processes their brand owner also runs.
  { id: 'a45', employee_id: 'e05', process_id: 'pr-marigold-acc', primary: false },
  { id: 'a46', employee_id: 'e18', process_id: 'pr-halcyon-cs', primary: false },
  { id: 'a47', employee_id: 'e25', process_id: 'pr-saffron-cs', primary: false },
  { id: 'a48', employee_id: 'e23', process_id: 'pr-vaya-retention', primary: false },
  // Kettle's second hand covers CS too, so the dated 365-day change is staffable.
  { id: 'a49', employee_id: 'e06', process_id: 'pr-kettle-cs', primary: false },
];

const HOLIDAY_SEED: Holiday[] = [
  { id: 'h01', date: '2026-01-01', name: "New Year's Day", applies_to_brand_ids: [] },
  { id: 'h02', date: '2026-01-26', name: 'Republic Day', applies_to_brand_ids: [] },
  { id: 'h03', date: '2026-03-03', name: 'Holi', applies_to_brand_ids: [] },
  { id: 'h04', date: '2026-05-01', name: 'May Day', applies_to_brand_ids: [] },
  { id: 'h05', date: '2026-08-15', name: 'Independence Day', applies_to_brand_ids: [] },
  { id: 'h06', date: '2026-10-02', name: 'Gandhi Jayanti', applies_to_brand_ids: [] },
  { id: 'h07', date: '2026-11-08', name: 'Diwali', applies_to_brand_ids: [] },
  { id: 'h08', date: '2026-12-25', name: 'Christmas Day', applies_to_brand_ids: [] },
  // Brand-specific closure: only Kettle Black observes its founders' day.
  { id: 'h09', date: '2026-12-18', name: "Kettle Black Founders' Day", applies_to_brand_ids: ['br-kettle'] },
  { id: 'h10', date: '2027-01-01', name: "New Year's Day", applies_to_brand_ids: [] },
  { id: 'h11', date: '2027-01-26', name: 'Republic Day', applies_to_brand_ids: [] },
  { id: 'h12', date: '2027-03-22', name: 'Holi', applies_to_brand_ids: [] },
  { id: 'h13', date: '2027-05-01', name: 'May Day', applies_to_brand_ids: [] },
  { id: 'h14', date: '2027-08-15', name: 'Independence Day', applies_to_brand_ids: [] },
  { id: 'h15', date: '2027-10-02', name: 'Gandhi Jayanti', applies_to_brand_ids: [] },
  { id: 'h16', date: '2027-11-08', name: 'Diwali', applies_to_brand_ids: [] },
  { id: 'h17', date: '2027-12-25', name: 'Christmas Day', applies_to_brand_ids: [] },
];

const TIME_OFF_SEED: TimeOffEntry[] = [
  {
    id: 't01',
    employee_id: 'e09',
    type: 'PLANNED_LEAVE',
    start_date: '2026-12-14',
    end_date: '2026-12-16',
    status: 'APPROVED',
    note: 'Family travel, approved 3 weeks ahead.',
  },
  {
    id: 't02',
    employee_id: 'e29',
    type: 'PLANNED_LEAVE',
    start_date: '2026-12-14',
    end_date: '2026-12-16',
    status: 'APPROVED',
    note: 'Relief lead booked before Devika\u2019s approval — the overlap is the demo gap.',
  },
  {
    id: 't03',
    employee_id: 'e18',
    type: 'COMP_OFF',
    start_date: '2026-12-08',
    end_date: '2026-12-08',
    status: 'APPROVED',
    note: 'Comp off for 29 Nov Halcyon coverage.',
  },
  {
    id: 't04',
    employee_id: 'e20',
    type: 'PLANNED_LEAVE',
    start_date: '2026-12-21',
    end_date: '2026-12-23',
    status: 'PENDING',
    note: 'Awaiting pod lead approval — not enforced in the roster yet.',
  },
  {
    id: 't05',
    employee_id: 'e28',
    type: 'UNAVAILABLE',
    start_date: '2026-12-26',
    end_date: '2026-12-26',
    status: 'APPROVED',
    note: 'Religious observance, cannot take the 365-day shift.',
  },
  {
    id: 't06',
    employee_id: 'e19',
    type: 'PLANNED_LEAVE',
    start_date: '2026-12-30',
    end_date: '2027-01-02',
    status: 'PENDING',
    note: 'Crosses the month boundary — approval would change both December and January.',
  },
];

/**
 * One deliberate manager override: Wildroot's owner worked two Sundays during a
 * backlog, which produces a long run, a fatigue warning and two comp-off credits
 * that expire in January. These are the only pins in the seed, so "clear pins"
 * has something to clear and the comp-off ledger has something to show.
 */
const OVERRIDE_SEED: RosterOverride[] = [
  {
    id: 'o01',
    date: '2026-12-06',
    employee_id: 'e09',
    kind: 'WORK_ON_OFF',
    note: 'NDR backlog; manager approved one Sunday.',
  },
  {
    id: 'o02',
    date: '2026-12-13',
    employee_id: 'e09',
    kind: 'WORK_ON_OFF',
    note: 'Second Sunday — visible fatigue risk before approved leave.',
  },
];

export function createSeedData(): AppData {
  const brands: Brand[] = BRAND_SEED.map((b) => ({
    id: b.id,
    name: b.name,
    code: b.code,
    operating_rule: b.operating_rule,
    pod_id: b.pod_id,
    rule_changes: b.change
      ? [{ id: `rc-${b.id}`, ...b.change }]
      : [],
  }));

  const processes: Process[] = PROCESS_SEED.map((p) => ({
    id: p.id,
    brand_id: p.brand_id,
    name: p.name,
    operating_rule_override: PROCESS_OVERRIDES[p.id] ?? null,
    min_headcount_default: p.min,
    day_specific_min_headcount: {
      ...(p.day ?? {}),
      ...(p.dates ?? {}),
    },
  }));

  const employees: Employee[] = EMPLOYEE_SEED.map((e) => ({
    id: e.id,
    name: e.name,
    pod_id: e.pod_id,
    role: e.role,
    default_weekly_offs: [...e.offs],
    preferences: { preferred_off_days: [...e.prefs], notes: '' },
    status: 'ACTIVE',
    joined_on: null,
    left_on: null,
  }));
  employees.push({
    ...LATE_JOINER,
    default_weekly_offs: [...LATE_JOINER.offs],
    preferences: { preferred_off_days: [...LATE_JOINER.prefs], notes: '' },
    status: 'ACTIVE',
    joined_on: '2026-12-15',
    left_on: null,
  });

  const processBrand = new Map(processes.map((p) => [p.id, p.brand_id]));

  const assignments: Assignment[] = ASSIGNMENT_SEED.map((a) => ({
    id: a.id,
    employee_id: a.employee_id,
    brand_id: processBrand.get(a.process_id) ?? '',
    process_id: a.process_id,
    is_primary_owner: a.primary,
  }));

  const pods: Pod[] = PODS.map((p) => ({ ...p }));

  return {
    version: 2,
    pods,
    employees,
    brands,
    processes,
    assignments,
    timeOff: TIME_OFF_SEED.map((t) => ({ ...t })),
    holidays: HOLIDAY_SEED.map((h) => ({ ...h })),
    overrides: OVERRIDE_SEED.map((o) => ({ ...o })),
    published: [],
  };
}
