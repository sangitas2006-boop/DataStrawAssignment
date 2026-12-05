import { useMemo, useState } from 'react';
import type { AppData, Roster, RosterDiffRow } from '../types';
import { longDate, monthLabel, shortDate } from '../engine/calendar';
import { describeDay, diffPublished, publishedFor } from '../engine/diff';
import { publishRoster, unpublishRoster } from '../store/actions';
import { useStore } from '../store/store';
import { Panel, StatCard, Tag } from '../components/ui';
import { cx } from '../lib/utils';

type FilterKey = 'all' | RosterDiffRow['change'];

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All changes' },
  { key: 'BRAND_CHANGED', label: 'Brand moves' },
  { key: 'STATE_CHANGED', label: 'Status changes' },
  { key: 'ADDED', label: 'Added days' },
  { key: 'REMOVED', label: 'Removed days' },
];

/**
 * Post-publish drift, shown as Before → After. The published roster is a frozen
 * snapshot; the right-hand side is regenerated from today's rules, so a change
 * to a leave record or a brand calendar shows up here rather than quietly
 * rewriting what the team was sent.
 */
export function ChangesView({
  data,
  roster,
  month,
}: {
  data: AppData;
  roster: Roster;
  month: string;
}) {
  const { update } = useStore();
  const [filter, setFilter] = useState<FilterKey>('all');
  const published = publishedFor(data, month);
  const rows = useMemo(() => diffPublished(data, roster, month), [data, roster, month]);
  const filtered = rows.filter((row) => filter === 'all' || row.change === filter);

  const counts = useMemo(() => {
    const tally = { BRAND_CHANGED: 0, STATE_CHANGED: 0, ADDED: 0, REMOVED: 0 };
    for (const row of rows) tally[row.change] += 1;
    return tally;
  }, [rows]);

  if (!published) {
    return (
      <div className="changes-view">
        <Panel
          title={`${monthLabel(month)} is still a draft`}
          subtitle="Publishing freezes the plan so later edits become an auditable delta."
        >
          <p className="small">
            Nothing has been signed off for this month. Publish the roster and every later change —
            a leave approval, a brand calendar shift, a manager pin — will appear here as a
            Before → After line with its cause, while the published version stays intact.
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => update((current) => publishRoster(current, roster))}
            >
              Publish {monthLabel(month)}
            </button>
          </div>
          {roster.stats.blocker_count > 0 && (
            <p className="panel__footnote">
              Publishing now would record {roster.stats.blocker_count} blocking gap
              {roster.stats.blocker_count === 1 ? '' : 's'}. They stay visible on the record.
            </p>
          )}
        </Panel>
      </div>
    );
  }

  const coverageDelta = roster.stats.coverage_rate - published.coverage_rate;

  return (
    <div className="changes-view">
      <div className="stat-grid stat-grid--tight">
        <StatCard
          label="Published"
          value={shortDate(published.published_at.slice(0, 10))}
          note={new Date(published.published_at).toLocaleTimeString(undefined, {
            hour: '2-digit',
            minute: '2-digit',
          })}
        />
        <StatCard
          label="Coverage at sign-off"
          value={`${published.coverage_rate.toFixed(1)}%`}
          note={`now ${roster.stats.coverage_rate.toFixed(1)}%`}
          tone={coverageDelta < 0 ? 'warning' : 'good'}
        />
        <StatCard
          label="Gaps at sign-off"
          value={published.blocker_count}
          note={`${published.critical_count} critical`}
          tone={published.blocker_count ? 'critical' : 'good'}
        />
        <StatCard
          label="Changes since"
          value={rows.length}
          note={rows.length ? 'review before telling the team' : 'plan unchanged'}
          tone={rows.length ? 'warning' : 'good'}
        />
      </div>

      <Panel
        title="Post-publish change log"
        subtitle={`${monthLabel(month)} · the left side is the signed-off plan, the right side is today's solved roster.`}
        actions={
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => {
              if (window.confirm('Unpublish this month? The change log stops tracking.')) {
                update((current) => unpublishRoster(current, month));
              }
            }}
          >
            Unpublish
          </button>
        }
        flush
      >
        <div className="change-filters">
          {FILTERS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={cx('chip', filter === option.key && 'is-on')}
              onClick={() => setFilter(option.key)}
            >
              {option.label}
              {option.key !== 'all' && (
                <span className="chip__count">{counts[option.key]}</span>
              )}
            </button>
          ))}
          <span className="muted small">{filtered.length} lines</span>
        </div>

        {filtered.length ? (
          <table className="table change-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Person</th>
                <th>Before</th>
                <th>After</th>
                <th>Likely cause</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const employee = data.employees.find((e) => e.id === row.employee_id);
                return (
                  <tr key={`${row.employee_id}|${row.date}`}>
                    <td className="mono small" title={longDate(row.date)}>
                      {shortDate(row.date)}
                    </td>
                    <td>
                      {employee?.name ?? row.employee_id}
                      <span className="muted small block">{employee?.role}</span>
                    </td>
                    <td className="small">
                      {row.change === 'ADDED' ? (
                        <span className="muted">not rostered</span>
                      ) : (
                        describeDay(data, row.before_state, row.before_brand_id)
                      )}
                    </td>
                    <td className="small">
                      {row.change === 'REMOVED' ? (
                        <span className="muted">not rostered</span>
                      ) : (
                        describeDay(data, row.after_state, row.after_brand_id)
                      )}
                    </td>
                    <td className="small muted">
                      <Tag tone={row.change === 'REMOVED' ? 'warning' : 'neutral'}>
                        {row.change.toLowerCase().replace('_', ' ')}
                      </Tag>{' '}
                      {row.cause}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="change-empty">
            {rows.length
              ? 'No lines of this type.'
              : 'The generated roster still matches the published plan exactly.'}
          </p>
        )}
      </Panel>

      <div className="two-col">
        <Panel title="What this does and does not promise">
          <ul className="rule-list">
            <li>
              The published entries are a frozen copy. Editing the rules never edits history; it
              creates a delta with a before and an after.
            </li>
            <li>
              The right-hand side is always the current solve. If a leave is removed, the person
              reappears on the plan and the line reads <em>Working</em> again.
            </li>
            <li>
              <strong>Likely cause</strong> is inferred from the data (approved absence, pin,
              reallocation, employment dates). It is evidence, not an audit trail with user
              identities.
            </li>
            <li>
              Republish replaces the snapshot with today's roster and clears this log. That is
              deliberate: the log is drift, not permanent history.
            </li>
          </ul>
        </Panel>
        <Panel title="Why drift is dangerous" subtitle="The failure this layer prevents.">
          <p className="small">
            Once a roster is sent to a pod, the rules keep moving: someone approves leave, a brand
            extends trading hours, a manager pins a swap. If the app only shows the live solve, the
            published sheet is stale but nobody can see where. Keeping the signed-off employee-days
            separately means the manager gets a precise list —{' '}
            <span className="mono small">14 Dec · Devika Rao · Working WLD → Planned leave</span> —
            instead of a vague warning that something changed.
          </p>
          <p className="panel__footnote">
            Draft, published and rules are three layers; overrides are a fourth. The engine can
            regenerate any of them without mutating another.
          </p>
        </Panel>
      </div>
    </div>
  );
}
