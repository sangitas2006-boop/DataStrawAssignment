import type { ReactElement, SVGProps } from 'react';

export type IconName =
  | 'overview'
  | 'roster'
  | 'coverage'
  | 'conflicts'
  | 'changes'
  | 'people'
  | 'configure'
  | 'help'
  | 'chevron';

const GLYPHS: Record<IconName, ReactElement> = {
  overview: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.6" />
      <rect x="13.5" y="3" width="7.5" height="4.5" rx="1.6" />
      <rect x="13.5" y="10.5" width="7.5" height="10.5" rx="1.6" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" />
    </>
  ),
  roster: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.2" />
      <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
      <path d="M7.5 13.5h3M13.5 13.5h3M7.5 17.5h3M13.5 17.5h3" />
    </>
  ),
  coverage: (
    <>
      <path d="M4 20v-6.5M10 20V6M16 20v-9" />
      <path d="M2.5 20h19" />
    </>
  ),
  conflicts: (
    <>
      <path d="M12 3.5l9 16.5H3z" />
      <path d="M12 9.5v4.5M12 17.2v.1" />
    </>
  ),
  changes: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3.5 4.5v4.5h4.5" />
      <path d="M12 8.5v4l2.8 1.7" />
    </>
  ),
  people: (
    <>
      <path d="M15.5 20v-1.8a4 4 0 0 0-4-4H6.5a4 4 0 0 0-4 4V20" />
      <circle cx="9" cy="7.2" r="3.7" />
      <path d="M21.5 20v-1.8a4 4 0 0 0-3-3.85M16 3.6a4 4 0 0 1 0 7.6" />
    </>
  ),
  configure: (
    <>
      <path d="M4 7h7M17 7h3M4 12h3M11 12h9M4 17h9M19 17h1" />
      <circle cx="14" cy="7" r="2.2" />
      <circle cx="8.5" cy="12" r="2.2" />
      <circle cx="16.5" cy="17" r="2.2" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.8.5-1.3 1-1.3 2M12 17.1v.1" />
    </>
  ),
  chevron: <path d="M6 9.5l6 6 6-6" />,
};

export function Icon({ name, className, ...rest }: { name: IconName; className?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `icon ${className}` : 'icon'}
      aria-hidden
      focusable="false"
      {...rest}
    >
      {GLYPHS[name]}
    </svg>
  );
}
