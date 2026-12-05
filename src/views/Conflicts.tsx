import { useMemo, useState } from 'react';
import type { AppData, ConflictCode, Roster, Severity } from '../types';
import { CONFLICT_LABEL } from '../types';
import { Panel, StatCard, Tag } from '../components/ui';
import { ConflictCard } from '../components/ConflictCard';
import { cx } from '../lib/utils';

const FILTERS: Array<{ key: 'all' | Severity; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'blocker', label: 'Blocking' },
  { key: 'critical', label: 'Critical' },
  { key: 'warning', label: 'Warnings' },
  { key: 'info', label: 'Info' },
];

export function ConflictsView({ data, roster }: { data: AppData; roster: Roster }) {
  const [severity, setSeverity] = useState<'all' | Severity>('all');
  const [code, setCode] = useState<'all' | ConflictCode>('all');
  const [brandId, setBrandId] = useState('all');

  const filtered = useMemo(
    () =>
      roster.conflicts.filter(
        (conflict) =>
          (severity === 'all' || conflict.severity === severity) &&
          (code === 'all' || conflict.code === code) &&
          (brandId === 'all' || conflict.brand_id === brandId),
      ),
    [roster.conflicts, severity, code, brandId],
  );

  const counts = useMemo(() => {
    const tally: Record<Severity, number> = { blocker: 0, critical: 0, warning: 0, info: 0 };
    for (const conflict of roster.conflicts) tally[conflict.severity] += 1;
    return tally;
  }, [roster.conflicts]);

  const codes = useMemo(() => {
    const present = new Set(roster.conflicts.map((c) => c.code));
    return (Object.keys(CONFLICT_LABEL) as ConflictCode[]).filter((key) => present.has(key));
  }, [roster.conflicts]);

  return (
    <div className="conflicts-view">
      <div className="stat-grid stat-grid--tight">
        <StatCard
          label="Blocking"
          value={counts.blocker}
          note="uncovered floor, no staff, double booking"
          tone={counts.blocker ? 'critical' : 'good'}
        />
        <StatCard
          label="Critical"
          value={counts.critical}
          note="rostered against an approved absence"
          tone={counts.critical ? 'critical' : 'good'}
        />
        <StatCard
          label="Warnings"
          value={counts.warning}
          note="fatigue, fairness, fragile cover"
          tone={counts.warning ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Informational"
          value={counts.info}
          note={`backup cover, calendar shifts, ${roster.entries.filter((e) => e.pulled_from).length} brand moves`}
        />
      </div>

      <section className="view-toolbar view-toolbar--stack">
        <div className="seg" role="group" aria-label="Severity filter">
          {FILTERS.map((filter) => (
            <button
              key={filter.key}
              type="button"
              className={cx('seg__btn', severity === filter.key && 'is-active')}
              onClick={() => setSeverity(filter.key)}
            >
              {filter.label}
              {filter.key !== 'all' && (
                <span className="seg__count">{counts[filter.key]}</span>
              )}
            </button>
          ))}
        </div>
        <div className="toolbar-filters">
          <label className="inline-field">
            <span>Code</span>
            <select
              className="input input--sm"
              value={code}
              onChange={(event) => setCode(event.target.value as 'all' | ConflictCode)}
            >
              <option value="all">All issue types</option>
              {codes.map((key) => (
                <option key={key} value={key}>
                  {CONFLICT_LABEL[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-field">
            <span>Brand</span>
            <select
              className="input input--sm"
              value={brandId}
              onChange={(event) => setBrandId(event.target.value)}
            >
              <option value="all">All brands</option>
              {data.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <span className="muted small">
            {filtered.length} of {roster.conflicts.length} flags
          </span>
        </div>
      </section>

      {filtered.length ? (
        <div className="conflict-list">
          {filtered.map((conflict) => (
            <ConflictCard key={conflict.id} conflict={conflict} data={data} />
          ))}
        </div>
      ) : (
        <Panel title="Nothing matches this filter">
          <p className="muted">
            Either the month is clean for this slice, or the filter is too narrow. The engine only
            reports what it can prove from the calendar and the assignments.
          </p>
          <p className="muted small">
            Hard rules: approved time off, brand calendars, one brand per person per day. Soft rules:
            preferred off days, even weekly-off spread, avoiding cross-brand moves.
          </p>
          <p className="panel__footnote">
            Tip: switch back to “All” to see backup-cover notes — they are informational, not failures.
          </p>
        </Panel>
      )}

      <Panel title="How flags are raised" subtitle="A flag is a fact plus a cause, never a silent repair.">
        <div className="rule-grid">
          <div>
            <Tag tone="blocker">Blocker</Tag>
            <p>
              A hard rule is broken: a process is below its floor, has no assigned staff, or a
              person is double booked. The roster should not be published until it is decided.
            </p>
          </div>
          <div>
            <Tag tone="critical">Critical</Tag>
            <p>
              Someone is rostered during an approved absence or another hard, dated restriction.
              This is an integrity breach, not a judgement call.
            </p>
          </div>
          <div>
            <Tag tone="warning">Warning</Tag>
            <p>
              Coverage holds but the plan is fragile, tiring or visibly unfair: one trained person,
              a long run without a break, an uneven weekly-off spread, a pending request, a
              cross-brand move.
            </p>
          </div>
          <div>
            <Tag tone="info">Info</Tag>
            <p>
              The engine did something worth knowing: a backup covered an approved leave, a brand
              changed its calendar mid-month, a leave crosses the month boundary. Nothing is broken.
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
