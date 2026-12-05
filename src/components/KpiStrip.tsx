import type { Roster } from '../types';
import { monthLabel } from '../engine/calendar';
import { cx } from '../lib/utils';

/**
 * The month's operational health, always visible under the toolbar. Deliberately
 * five numbers an ops lead would quote in a stand-up, not a dashboard of charts.
 */
export function KpiStrip({ roster, month }: { roster: Roster; month: string }) {
  const { stats } = roster;
  const flags = stats.blocker_count + stats.critical_count + stats.warning_count;
  return (
    <section className="kpi-strip" aria-label={`Operational health for ${monthLabel(month)}`}>
      <Kpi
        label="Coverage"
        value={`${stats.coverage_rate.toFixed(1)}%`}
        note={`${stats.filled_slots}/${stats.operating_slots} slots`}
        tone={stats.coverage_rate >= 100 ? 'good' : stats.coverage_rate >= 98 ? 'warning' : 'bad'}
      />
      <Kpi
        label="Uncovered process-days"
        value={stats.uncovered_process_days}
        note="below the floor"
        tone={stats.uncovered_process_days ? 'bad' : 'good'}
      />
      <Kpi
        label="Open flags"
        value={flags}
        note={`${stats.blocker_count} blocking · ${stats.critical_count} critical`}
        tone={flags ? 'warning' : 'good'}
      />
      <Kpi
        label="Weekly-off spread"
        value={`${stats.fairness_spread} d`}
        note="highest minus lowest"
        tone={stats.fairness_spread > 2 ? 'warning' : 'neutral'}
      />
      <Kpi
        label="Longest run"
        value={`${stats.max_consecutive_days} d`}
        note="consecutive, no weekly off"
        tone={stats.max_consecutive_days >= 7 ? 'warning' : 'neutral'}
      />
    </section>
  );
}

function Kpi({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string | number;
  note: string;
  tone: 'good' | 'warning' | 'bad' | 'neutral';
}) {
  return (
    <div className={cx('kpi', `kpi--${tone}`)}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value">{value}</span>
      <span className="kpi__note">{note}</span>
    </div>
  );
}
