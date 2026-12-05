import { useMemo, useState } from 'react';
import type { AppData, Roster } from '../types';
import { RULE_LABEL, STATE_LABEL } from '../types';
import { dayNumber, longDate, monthDates, ruleFor, shortDate, weekdayOf } from '../engine/calendar';
import { Panel, Tag } from '../components/ui';
import { cx } from '../lib/utils';

export function CoverageView({
  data,
  roster,
  month,
}: {
  data: AppData;
  roster: Roster;
  month: string;
}) {
  const dates = useMemo(() => monthDates(month), [month]);
  const [brandFilter, setBrandFilter] = useState('all');
  const [podFilter, setPodFilter] = useState('all');
  const [hideClosed, setHideClosed] = useState(true);
  const [selected, setSelected] = useState<{ processId: string; date: string } | null>(null);

  const coverageAt = useMemo(() => {
    const map = new Map<string, (typeof roster.coverage)[number]>();
    for (const cell of roster.coverage) map.set(`${cell.process_id}|${cell.date}`, cell);
    return map;
  }, [roster.coverage]);

  const brands = data.brands.filter(
    (brand) =>
      (brandFilter === 'all' || brand.id === brandFilter) &&
      (podFilter === 'all' || brand.pod_id === podFilter),
  );

  const rows = brands.flatMap((brand) =>
    data.processes
      .filter((p) => p.brand_id === brand.id)
      .map((process) => ({ brand, process })),
  );

  const selectedProcess = selected
    ? data.processes.find((p) => p.id === selected.processId)
    : undefined;
  const selectedBrand = selectedProcess
    ? data.brands.find((b) => b.id === selectedProcess.brand_id)
    : undefined;
  const selectedCell = selected
    ? coverageAt.get(`${selected.processId}|${selected.date}`)
    : undefined;

  return (
    <div className="coverage-view">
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
          <label className="inline-field">
            <span>Brand</span>
            <select
              className="input input--sm"
              value={brandFilter}
              onChange={(event) => setBrandFilter(event.target.value)}
            >
              <option value="all">All brands</option>
              {data.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={hideClosed}
              onChange={(event) => setHideClosed(event.target.checked)}
            />
            <span>Hide closed days</span>
          </label>
        </div>
        <div className="cov-legend">
          <span className="cov-chip cov-chip--ok">met</span>
          <span className="cov-chip cov-chip--short">short</span>
          <span className="cov-chip cov-chip--gap">0</span>
          <span className="cov-chip cov-chip--closed">closed</span>
        </div>
      </section>

      <Panel
        title="Assigned vs required"
        subtitle="Every cell is a process-day. Click one to see who covers it and why the floor is what it is."
        flush
      >
        <div className="matrix-wrap">
          <table className="matrix cov-matrix">
            <thead>
              <tr>
                <th className="matrix__name">Brand / process</th>
                {dates.map((date) => (
                  <th
                    key={date}
                    className={cx(
                      'matrix__day',
                      weekdayOf(date) === 'SUN' && 'is-sunday',
                    )}
                    title={longDate(date)}
                  >
                    <span className="matrix__dow">{weekdayOf(date).slice(0, 1)}</span>
                    <span className="matrix__dom">{dayNumber(date)}</span>
                  </th>
                ))}
                <th className="cov-total">Month</th>
              </tr>
            </thead>
            <tbody>
              {brands.map((brand) => {
                const brandProcesses = rows.filter((row) => row.brand.id === brand.id);
                return [
                  <tr key={`${brand.id}-head`} className="cov-brand-head">
                    <th colSpan={dates.length + 2}>
                      <span className="brand-code">{brand.code}</span>
                      <span>{brand.name}</span>
                      <span className="muted small">{RULE_LABEL[brand.operating_rule]}</span>
                    </th>
                  </tr>,
                  ...brandProcesses.map(({ process }) => {
                    const cells = dates
                      .map((date) => coverageAt.get(`${process.id}|${date}`))
                      .filter((cell): cell is NonNullable<typeof cell> => Boolean(cell));
                    const operating = cells.filter((c) => c.operating);
                    const required = operating.reduce((s, c) => s + c.required, 0);
                    const filled = operating.reduce(
                      (s, c) => s + Math.min(c.assigned, c.required),
                      0,
                    );
                    const rate = required ? (filled / required) * 100 : 100;
                    return (
                      <tr key={process.id}>
                        <th className="matrix__name">
                          <span className="matrix__row-title">{process.name}</span>
                          <span className="matrix__row-meta">
                            floor {process.min_headcount_default} ·{' '}
                            {ruleFor(brand, process) === brand.operating_rule
                              ? 'brand calendar'
                              : 'process override'}
                          </span>
                        </th>
                        {dates.map((date) => {
                          const cell = coverageAt.get(`${process.id}|${date}`);
                          if (!cell) {
                            return (
                              <td key={date} className="matrix__cell">
                                <span className="cell cell--empty">·</span>
                              </td>
                            );
                          }
                          if (!cell.operating) {
                            return (
                              <td key={date} className="matrix__cell">
                                <span className="cov-cell cov-cell--closed" title={cell.closed_reason ?? ''}>
                                  {hideClosed ? '' : '·'}
                                </span>
                              </td>
                            );
                          }
                          const short = cell.assigned < cell.required;
                          return (
                            <td key={date} className="matrix__cell">
                              <button
                                type="button"
                                className={cx(
                                  'cov-cell',
                                  short
                                    ? cell.assigned === 0
                                      ? 'cov-cell--gap'
                                      : 'cov-cell--short'
                                    : 'cov-cell--ok',
                                  selected?.processId === process.id &&
                                    selected.date === date &&
                                    'is-selected',
                                )}
                                title={`${longDate(date)} · ${cell.assigned} of ${cell.required}`}
                                onClick={() => setSelected({ processId: process.id, date })}
                              >
                                {cell.assigned}/{cell.required}
                              </button>
                            </td>
                          );
                        })}
                        <td className="cov-total mono">
                          <span className={rate < 100 ? 'text-critical' : 'text-good'}>
                            {rate.toFixed(1)}%
                          </span>
                        </td>
                      </tr>
                    );
                  }),
                ];
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {selected && selectedCell && selectedProcess && selectedBrand && (
        <Panel
          title={`${selectedBrand.name} · ${selectedProcess.name} · ${shortDate(selected.date)}`}
          subtitle="Cover detail for this process-day."
          actions={
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelected(null)}>
              Close
            </button>
          }
        >
          <div className="coverage-detail">
            <div>
              <p className="list-label">Status</p>
              {selectedCell.operating ? (
                <Tag tone={selectedCell.assigned >= selectedCell.required ? 'good' : 'critical'}>
                  {selectedCell.assigned} of {selectedCell.required} covered
                </Tag>
              ) : (
                <Tag tone="neutral">Closed — {selectedCell.closed_reason}</Tag>
              )}
            </div>
            <div>
              <p className="list-label">Covered by</p>
              <ul className="plain-list">
                {selectedCell.employee_ids.length ? (
                  selectedCell.employee_ids.map((id) => {
                    const person = data.employees.find((e) => e.id === id);
                    const entry = roster.entries.find(
                      (e) => e.employee_id === id && e.date === selected.date,
                    );
                    return (
                      <li key={id}>
                        {person?.name ?? id}{' '}
                        <span className="muted small">
                          {entry ? STATE_LABEL[entry.state] : ''}
                        </span>
                      </li>
                    );
                  })
                ) : (
                  <li className="muted">Nobody</li>
                )}
              </ul>
            </div>
            <div>
              <p className="list-label">Assigned roster</p>
              <ul className="plain-list">
                {data.assignments
                  .filter((a) => a.process_id === selectedProcess.id)
                  .map((assignment) => {
                    const person = data.employees.find((e) => e.id === assignment.employee_id);
                    const entry = roster.entries.find(
                      (e) => e.employee_id === assignment.employee_id && e.date === selected.date,
                    );
                    return (
                      <li key={assignment.id}>
                        {person?.name ?? assignment.employee_id}{' '}
                        {assignment.is_primary_owner && <em className="muted small">primary</em>}
                        <span className="muted small">
                          {' '}
                          — {entry ? STATE_LABEL[entry.state].toLowerCase() : 'not rostered'}
                        </span>
                      </li>
                    );
                  })}
              </ul>
            </div>
            <div>
              <p className="list-label">Floor for this day</p>
              <p className="small">
                {selectedProcess.day_specific_min_headcount[selected.date] !== undefined
                  ? `Date override: ${selectedProcess.day_specific_min_headcount[selected.date]}`
                  : selectedProcess.day_specific_min_headcount[weekdayOf(selected.date)] !== undefined
                    ? `${weekdayOf(selected.date)} override: ${
                        selectedProcess.day_specific_min_headcount[weekdayOf(selected.date)]
                      }`
                    : `Process default: ${selectedProcess.min_headcount_default}`}
              </p>
              <p className="muted small">
                Calendar: {RULE_LABEL[ruleFor(selectedBrand, selectedProcess)]}
              </p>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
