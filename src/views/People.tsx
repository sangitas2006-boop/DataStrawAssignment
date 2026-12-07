import { Fragment, useMemo, useState } from 'react';
import type { AppData, Roster } from '../types';
import { STATE_CODE, STATE_LABEL, WEEKDAY_LABEL } from '../types';
import { monthDates, shortDate } from '../engine/calendar';
import { compOffLedger } from '../engine/compoff';
import { Panel, Tag } from '../components/ui';
import { cx } from '../lib/utils';

export function PeopleView({
  data,
  roster,
  month,
}: {
  data: AppData;
  roster: Roster;
  month: string;
}) {
  const dates = useMemo(() => monthDates(month), [month]);
  // Balances are read as of the end of the month being viewed, so the number does
  // not drift with the wall clock.
  const compOff = useMemo(
    () => compOffLedger(data, dates[dates.length - 1] ?? `${month}-01`),
    [data, dates, month],
  );
  const [expanded, setExpanded] = useState<string | null>(null);
  const [podFilter, setPodFilter] = useState('all');

  const rows = useMemo(() => {
    const active = data.employees.filter(
      (employee) =>
        employee.status === 'ACTIVE' &&
        (podFilter === 'all' || employee.pod_id === podFilter),
    );
    return active.map((employee) => {
      const entries = roster.entries.filter((e) => e.employee_id === employee.id);
      const count = (state: string) => entries.filter((e) => e.state === state).length;
      const daily = new Map(entries.map((entry) => [entry.date, entry]));
      const primary = data.assignments.find(
        (a) => a.employee_id === employee.id && a.is_primary_owner,
      );
      const brand = primary
        ? data.brands.find((b) => b.id === primary.brand_id)
        : data.brands.find((b) =>
            data.assignments.some(
              (a) => a.employee_id === employee.id && a.brand_id === b.id,
            ),
          );
      return {
        employee,
        brand,
        working: count('WORKING'),
        offs: count('WEEKLY_OFF'),
        leave: count('LEAVE') + count('COMP_OFF') + count('UNAVAILABLE'),
        holiday: count('HOLIDAY_OFF'),
        standby: count('STANDBY'),
        compOff: compOff.get(employee.id),
        daily,
        pod: data.pods.find((p) => p.id === employee.pod_id),
      };
    });
  }, [data, roster.entries, podFilter, compOff]);

  const maxOffs = Math.max(1, ...rows.map((row) => row.offs));
  const minOffs = Math.min(...rows.map((row) => row.offs));
  const totalStandby = rows.reduce((sum, row) => sum + row.standby, 0);

  return (
    <div className="people-view">
      <section className="view-toolbar">
        <div className="toolbar-filters">
          <label className="inline-field">
            <span>Pod</span>
            <select
              className="input input--sm"
              value={podFilter}
              onChange={(event) => setPodFilter(event.target.value)}
            >
              <option value="all">All pods</option>
              {data.pods.map((pod) => (
                <option key={pod.id} value={pod.id}>
                  {pod.name}
                </option>
              ))}
            </select>
          </label>
          <span className="muted small">
            {rows.length} active people · {totalStandby} unassigned available days this month
          </span>
        </div>
        <div className="balance-summary">
          <span>
            Weekly offs spread: <strong>{minOffs}</strong> to <strong>{maxOffs}</strong> days
          </span>
        </div>
      </section>

      <Panel
        title="Availability ledger"
        subtitle="One line per person. Expand a row for the day-by-day strip."
        flush
      >
        <table className="table people-table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Pod / brand</th>
              <th>Fixed weekly offs</th>
              <th>Preferences</th>
              <th className="num">Working</th>
              <th className="num">Off</th>
              <th className="num">Leave</th>
              <th className="num">Free</th>
              <th className="num">Comp off</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isOpen = expanded === row.employee.id;
              return (
                <Fragment key={row.employee.id}>
                  <tr className={cx(isOpen && 'is-open')}>
                    <td>
                      <button
                        type="button"
                        className="linkbtn"
                        onClick={() => setExpanded(isOpen ? null : row.employee.id)}
                      >
                        {row.employee.name}
                      </button>
                      <span className="muted small block">{row.employee.role}</span>
                      {(row.employee.joined_on || row.employee.left_on) && (
                        <span className="muted small block mono">
                          {row.employee.joined_on ? `joins ${row.employee.joined_on}` : ''}
                          {row.employee.joined_on && row.employee.left_on ? ' · ' : ''}
                          {row.employee.left_on ? `leaves ${row.employee.left_on}` : ''}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="small">{row.pod?.name}</span>
                      <span className="muted small block">{row.brand?.name ?? 'No brand'}</span>
                    </td>
                    <td className="small">
                      {row.employee.default_weekly_offs
                        .map((d) => WEEKDAY_LABEL[d])
                        .join(', ') || '—'}
                    </td>
                    <td className="small muted">
                      {row.employee.preferences.preferred_off_days
                        .map((d) => WEEKDAY_LABEL[d])
                        .join(', ') || '—'}
                    </td>
                    <td className="num mono">{row.working}</td>
                    <td className="num mono">{row.offs}</td>
                    <td className="num mono">{row.leave}</td>
                    <td className="num mono">{row.standby}</td>
                    <td className="num">
                      <span className="mono">{row.compOff?.available ?? 0}</span>
                      {row.compOff?.next_expiry && (
                        <span className="muted small block">
                          by {shortDate(row.compOff.next_expiry)}
                        </span>
                      )}
                      {!row.compOff?.available && row.compOff?.expired ? (
                        <span className="muted small block">{row.compOff.expired} lapsed</span>
                      ) : null}
                    </td>
                    <td>
                      <div className="meter meter--tight">
                        <div className="meter__bar">
                          <span style={{ width: `${(row.offs / maxOffs) * 100}%` }} />
                        </div>
                        <span className="mono small">{row.offs}</span>
                      </div>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="strip-row">
                      <td colSpan={10}>
                        <div className="strip">
                          {dates.map((date) => {
                            const entry = row.daily.get(date);
                            if (!entry) {
                              return (
                                <span key={date} className="strip__cell strip__cell--empty">
                                  ·
                                </span>
                              );
                            }
                            return (
                              <span
                                key={date}
                                className={cx(
                                  'strip__cell',
                                  `strip__cell--${entry.state.toLowerCase()}`,
                                )}
                                title={`${date} · ${STATE_LABEL[entry.state]}${
                                  entry.brand_id
                                    ? ` · ${data.brands.find((b) => b.id === entry.brand_id)?.name}`
                                    : ''
                                }`}
                              >
                                {entry.state === 'WORKING'
                                  ? data.brands.find((b) => b.id === entry.brand_id)?.code ?? 'W'
                                  : STATE_CODE[entry.state]}
                              </span>
                            );
                          })}
                        </div>
                        <p className="muted small">
                          {dates.length} days ·{' '}
                          {row.employee.preferences.notes || 'No notes on file.'}
                        </p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <div className="two-col">
        <Panel title="Balance notes" subtitle="Weekly offs are fixed, so the balance is a design choice.">
          <p className="small">
            The most weekly offs anyone receives this month is {maxOffs}; the least is {minOffs}.
            Because weekly offs are a hard constraint, the practical lever is the pattern people
            were hired onto — not the monthly solve. Rotating patterns live in{' '}
            <em>Configure → People</em>.
          </p>
          <p className="small">
            Working a configured rest day trades a day off for coverage, so each
            <code> WORK_ON_OFF </code> pin earns one comp off, valid for 30 days. The column above
            is that balance: credits earned minus approved comp-off days taken.
          </p>
          <p className="small muted">
            {totalStandby} person-days are available but unassigned. That is the pool used first for
            cover suggestions; it is also a signal that the pod is over-staffed on quiet weekdays.
          </p>
        </Panel>
        <Panel title="Fairness guardrails" subtitle="What the engine will and will not trade away.">
          <ul className="rule-list">
            <li>Weekly offs are never overridden to fix a gap. The gap is reported instead.</li>
            <li>Preferred off days never block a shift; they only appear as informational flags.</li>
            <li>Cross-brand moves only happen when the releasing brand stays above its floors.</li>
            <li>One brand per person per day, regardless of how many processes that brand runs.</li>
          </ul>
          <p className="panel__footnote">
            Weekly-off counts are calendar counts, not equity scores — a 31-day month raises them
            all by roughly one.
          </p>
        </Panel>
      </div>

      {rows.length === 0 && (
        <p className="muted">No active people in this pod. Add someone in Configure → People.</p>
      )}

      <div className="legend">
        <span className="legend__item">
          <i className="swatch swatch--working" /> Working
        </span>
        <span className="legend__item">
          <i className="swatch swatch--weekly_off" /> Weekly off (—)
        </span>
        <span className="legend__item">
          <i className="swatch swatch--leave" /> PL
        </span>
        <span className="legend__item">
          <i className="swatch swatch--comp_off" /> CO
        </span>
        <span className="legend__item">
          <i className="swatch swatch--holiday_off" /> H
        </span>
        <span className="legend__item">
          <Tag tone="neutral">·</Tag> available
        </span>
      </div>
    </div>
  );
}
