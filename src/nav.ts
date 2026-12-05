import type { IconName } from './components/Icon';

export type ViewKey =
  | 'overview'
  | 'roster'
  | 'coverage'
  | 'conflicts'
  | 'changes'
  | 'people'
  | 'configure';

export type NavGroup = 'Planning' | 'Operations' | 'Workspace';

export interface NavItem {
  key: ViewKey;
  label: string;
  hint: string;
  group: NavGroup;
  icon: IconName;
}

export const NAV_ITEMS: NavItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    hint: 'How the month is tracking',
    group: 'Planning',
    icon: 'overview',
  },
  {
    key: 'roster',
    label: 'Roster',
    hint: 'Who works where, day by day',
    group: 'Planning',
    icon: 'roster',
  },
  {
    key: 'coverage',
    label: 'Coverage',
    hint: 'Required versus assigned, per brand',
    group: 'Planning',
    icon: 'coverage',
  },
  {
    key: 'conflicts',
    label: 'Conflicts',
    hint: 'Gaps and risks that need a decision',
    group: 'Operations',
    icon: 'conflicts',
  },
  {
    key: 'changes',
    label: 'Change log',
    hint: 'What moved since the last publish',
    group: 'Operations',
    icon: 'changes',
  },
  {
    key: 'people',
    label: 'People',
    hint: 'Availability, leave and weekly offs',
    group: 'Workspace',
    icon: 'people',
  },
  {
    key: 'configure',
    label: 'Configure',
    hint: 'Brands, processes, people and rules',
    group: 'Workspace',
    icon: 'configure',
  },
];

export const NAV_GROUPS: Array<{ name: NavGroup; items: NavItem[] }> = (
  ['Planning', 'Operations', 'Workspace'] as NavGroup[]
).map((name) => ({ name, items: NAV_ITEMS.filter((item) => item.group === name) }));
