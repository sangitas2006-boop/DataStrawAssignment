/**
 * Product mark: three roster cells and one coral dot — a shifted person on the
 * plan. Geometric, no letterform, and still readable at 16px in a favicon.
 */
export function LogoMark({
  size = 28,
  tone = 'ink',
  className,
}: {
  size?: number;
  tone?: 'ink' | 'cream';
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label="Rota Desk"
      focusable="false"
    >
      <rect width="40" height="40" rx="7" fill={tone === 'ink' ? '#151b31' : '#f6f1e7'} />
      <rect
        x="7"
        y="7"
        width="12"
        height="12"
        rx="2"
        fill={tone === 'ink' ? '#f6f1e7' : '#151b31'}
      />
      <rect
        x="21"
        y="7"
        width="12"
        height="12"
        rx="2"
        fill={tone === 'ink' ? '#f6f1e7' : '#151b31'}
      />
      <rect
        x="7"
        y="21"
        width="12"
        height="12"
        rx="2"
        fill={tone === 'ink' ? '#f6f1e7' : '#151b31'}
      />
      <circle cx="27" cy="27" r="6" fill="#ff5858" />
    </svg>
  );
}
