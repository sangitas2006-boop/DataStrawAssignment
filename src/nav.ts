export type ViewKey =
  | 'overview'
  | 'roster'
  | 'coverage'
  | 'conflicts'
  | 'changes'
  | 'people'
  | 'configure';

export const NAV_ITEMS: Array<{ key: ViewKey; label: string; hint: string }> = [
  { key: 'overview', label: 'Overview', hint: 'Month health at a glance' },
  { key: 'roster', label: 'Roster', hint: 'Company, pod, brand, process, person' },
  { key: 'coverage', label: 'Coverage', hint: 'Assigned vs required, per day' },
  { key: 'conflicts', label: 'Conflict centre', hint: 'Gaps, risks and suggested cover' },
  { key: 'changes', label: 'Change log', hint: 'Draft, published and what moved since' },
  { key: 'people', label: 'People', hint: 'Availability and weekly-off balance' },
  { key: 'configure', label: 'Configure', hint: 'Brands, processes, people, rules' },
];
