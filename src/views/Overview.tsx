import { useMemo } from 'react';
import type { AppData, Roster } from '../types';
import { RULE_LABEL, SEVERITY_RANK, WEEKDAY_LABEL } from '../types';
import { longDate, monthLabel, shortDate } from '../engine/calendar';
import { diffPublished, publishedFor } from '../engine/diff';
import { Panel, StatCard, Tag } from '../components/ui';
import { CONFLICT_LABEL } from '../types';
import type { ViewKey } from '../nav';

export function Overview({
  data,
  roster,
  month,
  onNavigate,
}: {
  data: AppData;
  roster: Roster;
  month: string;
  onNavigate: (view: ViewKey) => void;
}) {
  const brandStats = useMemo(() => {
    return data.brands
      .map((brand) => {
        const processes = data.processes.filter((p) => p.brand_id === brand.id);
        const cells = roster.coverage.filter((c) => c.brand_id === brand.id && c.operating);
        const required = cells.reduce((sum, c) => sum + c.required, 0);
        const filled = cells.reduce((sum, c) => sum + Math.min(c.assigned, c.required), 0);
        const gaps = cells.filter((c) => c.assigned < c.required).length;
        const operatingDays = new Set(cells.map((c) => c.date)).size;
        const staff = new Set(
          data.assignments.filter((a) => a.brand_id === brand.id).map((a) => a.employee_id),
        );
        const pod = data.pods.find((p) => p.id === brand.pod_id);
        return {
          brand,
          processes: processes.length,
          required,
          filled,
          gaps,
          operatingDays,
          staff: staff.size,
          pod,
          coverage: required ? (filled / required) * 100 : 100,
        };
      })
      .sort((a, b) => a.coverage - b.coverage || b.gaps - a.gaps);
  }, [data, roster.coverage]);

  const attention = useMemo(
    () =>
      [...roster.conflicts]
        .filter((c) => c.severity !== 'info')
        .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
        .slice(0, 6),
    [roster.conflicts],
  );

  const offSpread = useMemo(() => {
    const monthStart = `${month}-01`;
    const counts = data.employees
      .filter((e) => e.status === 'ACTIVE')
      // A mid-month joiner has fewer offs by design; exclude them from the range.
      .filter((e) => !e.joined_on || e.joined_on <= monthStart)
      .map((employee) => ({
        employee,
        offs: roster.entries.filter(
          (e) => e.employee_id === employee.id && e.state === 'WEEKLY_OFF',
        ).length,
        working: roster.entries.filter(
          (e) => e.employee_id === employee.id && e.state === 'WORKING',
        ).length,
      }))
      .sort((a, b) => b.offs - a.offs);
    const max = Math.max(1, ...counts.map((c) => c.offs));
    return { counts, max };
  }, [data.employees, roster.entries, month]);

  const holidays = data.holidays
    .filter((h) => h.date.startsWith(month))
    .sort((a, b) => a.date.localeCompare(b.date));

  const timeOff = data.timeOff
    .filter((t) => t.end_date >= `${month}-01` && t.start_date <= `${month}-31`)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const { stats } = roster;
  const published = publishedFor(data, month);
  const drift = published ? diffPublished(data, roster, month) : [];

  return (
    <div className="overview">
      <section className="hero">
        <div className="hero__copy">
          <p className="eyebrow">Roster month · {monthLabel(month)}</p>
          <h2 className="hero__title">
            {published
              ? drift.length
                ? `${drift.length} change${
                    drift.length === 1 ? '' : 's'
                  } since this plan was published.`
                : 'The published plan still matches the current rules.'
              : stats.blocker_count > 0
                ? `${stats.blocker_count} gap${
                    stats.blocker_count === 1 ? '' : 's'
                  } need a decision before you publish.`
                : 'Every operating day is covered on the current rules.'}
          </h2>
          <p className="hero__sub">
            {stats.active_employee_count} people across {stats.brand_count} brands and{' '}
            {stats.process_count} processes. {stats.filled_slots} of {stats.operating_slots}{' '}
            staffing slots filled this month ({stats.coverage_rate.toFixed(1)}%).
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => onNavigate('roster')}>
              Open the roster
            </button>
            <button type="button" className="btn" onClick={() => onNavigate('conflicts')}>
              Review{' '}
              {stats.blocker_count + stats.critical_count + stats.warning_count} flags
            </button>
          </div>
        </div>
        <div className="hero__figure">
          <span className="hero__figure-value">{stats.coverage_rate.toFixed(1)}%</span>
          <span className="hero__figure-label">coverage against published floors</span>
          <div className="hero__figure-rule">
            <span style={{ width: `${Math.min(100, stats.coverage_rate)}%` }} />
          </div>
        </div>
      </section>

      <div className="stat-grid">
        <StatCard
          label="Coverage"
          value={`${stats.coverage_rate.toFixed(1)}%`}
          note={`${stats.filled_slots} / ${stats.operating_slots} slots`}
          tone={stats.coverage_rate > 99 ? 'good' : 'warning'}
        />
        <StatCard
          label="Blocking"
          value={stats.blocker_count}
          note="uncovered process-days"
          tone={stats.blocker_count ? 'critical' : 'good'}
        />
        <StatCard
          label="Warnings"
          value={stats.warning_count}
          note={`${stats.fairness_spread} d off-spread · ${stats.max_consecutive_days} d longest run`}
          tone={stats.warning_count ? 'warning' : 'neutral'}
        />
        <StatCard label="Working days" value={stats.working_days} note="person-days assigned" />
        <StatCard
          label="Leave & comp"
          value={stats.leave_days + stats.comp_off_days}
          note="approved days off"
        />
        <StatCard
          label="Holiday"
          value={stats.holiday_days}
          note={`${holidays.length} closures this month`}
        />
      </div>

      <div className="two-col">
        <Panel
          title="Brand coverage"
          subtitle="Weakest first. Every brand keeps its own operating calendar."
          actions={
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('coverage')}>
              Day grid
            </button>
          }
          flush
        >
          <table className="table brand-table">
            <thead>
              <tr>
                <th>Brand</th>
                <th>Calendar</th>
                <th className="num">Staff</th>
                <th className="num">Open days</th>
                <th>Coverage</th>
                <th className="num">Gaps</th>
              </tr>
            </thead>
            <tbody>
              {brandStats.map((row) => (
                <tr key={row.brand.id}>
                  <td>
                    <div className="brand-name">
                      <span className="brand-code">{row.brand.code}</span>
                      <span>{row.brand.name}</span>
                    </div>
                    <span className="muted small">{row.pod?.name}</span>
                  </td>
                  <td className="muted small">{RULE_LABEL[row.brand.operating_rule]}</td>
                  <td className="num mono">{row.staff}</td>
                  <td className="num mono">{row.operatingDays}</td>
                  <td>
                    <div className="meter">
                      <div className="meter__bar">
                        <span
                          className={row.coverage < 100 ? 'is-short' : undefined}
                          style={{ width: `${Math.max(2, row.coverage)}%` }}
                        />
                      </div>
                      <span className="mono small">{row.coverage.toFixed(1)}%</span>
                    </div>
                  </td>
                  <td className="num">
                    {row.gaps ? (
                      <Tag tone="critical">{row.gaps}</Tag>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel
          title="Needs a decision"
          subtitle="Ranked by operational weight, not by date."
          actions={
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('conflicts')}>
              All flags
            </button>
          }
        >
          {attention.length ? (
            <ul className="pulse">
              {attention.map((conflict) => (
                <li key={conflict.id}>
                  <div className="pulse__head">
                    <Tag tone={conflict.severity}>{conflict.severity}</Tag>
                    <span className="pulse__code">{CONFLICT_LABEL[conflict.code]}</span>
                    <span className="pulse__date">
                      {conflict.date ? shortDate(conflict.date) : 'config'}
                    </span>
                  </div>
                  <p className="pulse__title">{conflict.title}</p>
                  <p className="pulse__detail">
                    {conflict.suggestions.length
                      ? `Cover option: ${
                          data.employees.find(
                            (employee) => employee.id === conflict.suggestions[0].employee_id,
                          )?.name ?? 'a free colleague'
                        } — ${conflict.suggestions[0].reason.toLowerCase()}.`
                      : conflict.detail.slice(0, 150)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              No open risks. Warnings appear here when a process depends on a single person or a
              backup chain.
            </p>
          )}
        </Panel>
      </div>

      <div className="two-col">
        <Panel
          title="Weekly-off balance"
          subtitle="Weekly offs are fixed per person; the metre shows who carries the most."
          actions={
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('people')}>
              People
            </button>
          }
        >
          <div className="balance">
            {offSpread.counts.slice(0, 10).map((row) => (
              <div key={row.employee.id} className="balance__row">
                <span className="balance__name">{row.employee.name}</span>
                <div className="balance__bar">
                  <span style={{ width: `${(row.offs / offSpread.max) * 100}%` }} />
                </div>
                <span className="balance__value mono">{row.offs}</span>
                <span className="balance__sub muted small">
                  {row.employee.default_weekly_offs.map((d) => WEEKDAY_LABEL[d]).join(', ')}
                </span>
              </div>
            ))}
          </div>
          <p className="panel__footnote">
            Highest {offSpread.max} days, lowest {offSpread.counts.length ? offSpread.counts[offSpread.counts.length - 1].offs : 0}. Working days per person:{' '}
            {Math.round(stats.working_days / Math.max(1, stats.active_employee_count))} on average.
          </p>
        </Panel>

        <Panel title="Closures & time off" subtitle="What removes a person or a process from a day.">
          <div className="split-lists">
            <div>
              <p className="list-label">Public holidays</p>
              {holidays.length ? (
                <ul className="date-list">
                  {holidays.map((holiday) => (
                    <li key={holiday.id}>
                      <span className="mono">{shortDate(holiday.date)}</span>
                      <span>
                        {holiday.name}
                        {holiday.applies_to_brand_ids.length > 0 && (
                          <em className="muted small">
                            {' '}
                            ·{' '}
                            {holiday.applies_to_brand_ids
                              .map((id) => data.brands.find((b) => b.id === id)?.code)
                              .join(', ')}{' '}
                            only
                          </em>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No holidays in this month.</p>
              )}
            </div>
            <div>
              <p className="list-label">Time off</p>
              {timeOff.length ? (
                <ul className="date-list">
                  {timeOff.map((entry) => {
                    const person = data.employees.find((e) => e.id === entry.employee_id);
                    return (
                      <li key={entry.id}>
                        <span className="mono">
                          {shortDate(entry.start_date)}
                          {entry.end_date !== entry.start_date && `–${shortDate(entry.end_date)}`}
                        </span>
                        <span>
                          {person?.name}
                          <em className="muted small">
                            {' '}
                            · {entry.type.toLowerCase().replace('_', ' ')} · {entry.status.toLowerCase()}
                          </em>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted small">No time off recorded.</p>
              )}
            </div>
          </div>
          <p className="panel__footnote">
            Next closure: {holidays[0] ? longDate(holidays[0].date) : 'none this month'}.
          </p>
        </Panel>
      </div>
    </div>
  );
}
