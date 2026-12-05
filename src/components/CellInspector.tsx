import { useMemo, useState } from 'react';
import type { AppData, Roster } from '../types';
import { RULE_LABEL, STATE_LABEL, TIME_OFF_LABEL, WEEKDAY_LABEL } from '../types';
import { longDate, ruleFor, staffingFloor, weekdayOf } from '../engine/calendar';
import { useStore } from '../store/store';
import {
  addTimeOff,
  assignCover,
  clearDayOverrides,
  setOverride,
} from '../store/actions';
import { uid } from '../lib/utils';
import { Field, Tag } from './ui';
import type { GridSelection } from './RosterGrid';

export function CellInspector({
  data,
  roster,
  selection,
  onClose,
}: {
  data: AppData;
  roster: Roster;
  selection: GridSelection;
  onClose: () => void;
}) {
  const { update } = useStore();
  const [processChoice, setProcessChoice] = useState('');
  const [notice, setNotice] = useState('');

  const employee = data.employees.find((e) => e.id === selection.employeeId);
  const entry = employee
    ? roster.entries.find((e) => e.employee_id === employee.id && e.date === selection.date)
    : undefined;
  const brand = data.brands.find((b) => b.id === (selection.brandId ?? entry?.brand_id));
  const process = data.processes.find((p) => p.id === selection.processId);
  const cell = process
    ? roster.coverage.find((c) => c.process_id === process.id && c.date === selection.date)
    : undefined;

  const brandById = useMemo(() => new Map(data.brands.map((b) => [b.id, b])), [data.brands]);
  const employeeById = useMemo(
    () => new Map(data.employees.map((e) => [e.id, e])),
    [data.employees],
  );

  const dayConflicts = roster.conflicts.filter((conflict) => {
    if (conflict.date !== selection.date) return false;
    if (selection.kind === 'process') return conflict.process_id === selection.processId;
    return (
      conflict.employee_id === selection.employeeId ||
      (conflict.brand_id && conflict.brand_id === entry?.brand_id)
    );
  });

  const gapConflict = cell
    ? roster.conflicts.find(
        (c) =>
          c.code === 'COVERAGE_GAP' &&
          c.date === selection.date &&
          c.process_id === cell.process_id,
      )
    : undefined;

  /** Consecutive working days ending on the selected date, so fatigue is visible per cell. */
  const run = employee
    ? (() => {
        let count = 0;
        let cursor = selection.date;
        for (let guard = 0; guard < 31; guard += 1) {
          const day = roster.entries.find(
            (e) => e.employee_id === employee.id && e.date === cursor,
          );
          if (!day || day.state !== 'WORKING') break;
          count += 1;
          const d = new Date(`${cursor}T00:00:00`);
          d.setDate(d.getDate() - 1);
          cursor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
            d.getDate(),
          ).padStart(2, '0')}`;
        }
        return count;
      })()
    : 0;

  const assign = (employeeId: string) => {
    if (!brand) return;
    update((current) =>
      assignCover(current, {
        date: selection.date,
        employee_id: employeeId,
        brand_id: brand.id,
        process_id: process?.id,
      }),
    );
    setNotice('Assignment pinned. The roster recalculated immediately.');
  };

  return (
    <aside className="inspector">
      <header className="inspector__head">
        <div>
          <p className="eyebrow">Day detail</p>
          <h3 className="inspector__title">
            {selection.kind === 'process' ? process?.name ?? 'Process' : employee?.name ?? 'Person'}
          </h3>
          <p className="inspector__date">{longDate(selection.date)}</p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          Close
        </button>
      </header>

      {notice && <p className="inspector__notice">{notice}</p>}

      {selection.kind === 'employee' && employee && entry && (
        <div className="inspector__body">
          <dl className="detail-list">
            <div>
              <dt>Status</dt>
              <dd>
                <Tag
                  tone={
                    entry.state === 'WORKING'
                      ? 'good'
                      : entry.state === 'STANDBY'
                        ? 'neutral'
                        : 'warning'
                  }
                >
                  {STATE_LABEL[entry.state]}
                </Tag>
              </dd>
            </div>
            <div>
              <dt>Brand</dt>
              <dd>{entry.brand_id ? brandById.get(entry.brand_id)?.name : '—'}</dd>
            </div>
            <div>
              <dt>Processes</dt>
              <dd>
                {entry.process_ids.length
                  ? entry.process_ids
                      .map((id) => data.processes.find((p) => p.id === id)?.name ?? id)
                      .join(' / ')
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Weekly offs</dt>
              <dd>
                {employee.default_weekly_offs.map((d) => WEEKDAY_LABEL[d]).join(', ') || 'None'}
              </dd>
            </div>
            <div>
              <dt>Preferred</dt>
              <dd>
                {employee.preferences.preferred_off_days
                  .map((d) => WEEKDAY_LABEL[d])
                  .join(', ') || 'No preference'}
              </dd>
            </div>
            {(employee.joined_on || employee.left_on) && (
              <div>
                <dt>Employment</dt>
                <dd>
                  {employee.joined_on ? `from ${employee.joined_on}` : ''}
                  {employee.joined_on && employee.left_on ? ' · ' : ''}
                  {employee.left_on ? `until ${employee.left_on}` : ''}
                </dd>
              </div>
            )}
            {run > 1 && (
              <div>
                <dt>Current run</dt>
                <dd>
                  {run} consecutive working day{run === 1 ? '' : 's'}
                  {run >= 7 ? ' — fatigue signal' : ''}
                </dd>
              </div>
            )}
            {entry.note && (
              <div>
                <dt>Engine note</dt>
                <dd>{entry.note}</dd>
              </div>
            )}
            {data.overrides.some(
              (o) => o.employee_id === employee.id && o.date === selection.date && o.note,
            ) && (
              <div>
                <dt>Manager note</dt>
                <dd>
                  {
                    data.overrides.find(
                      (o) => o.employee_id === employee.id && o.date === selection.date,
                    )?.note
                  }
                </dd>
              </div>
            )}
          </dl>

          <div className="inspector__actions">
            <p className="inspector__label">Change this day</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--sm"
                onClick={() =>
                  update((current) =>
                    addTimeOff(current, {
                      employee_id: employee.id,
                      type: 'PLANNED_LEAVE',
                      start_date: selection.date,
                      end_date: selection.date,
                      note: 'Added from day detail.',
                    }),
                  )
                }
              >
                Approved leave
              </button>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() =>
                  update((current) =>
                    addTimeOff(current, {
                      employee_id: employee.id,
                      type: 'COMP_OFF',
                      start_date: selection.date,
                      end_date: selection.date,
                      note: 'Added from day detail.',
                    }),
                  )
                }
              >
                Comp off
              </button>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() =>
                  update((current) =>
                    setOverride(current, {
                      id: uid('o'),
                      date: selection.date,
                      employee_id: employee.id,
                      kind: 'FORCE_OFF',
                      note: 'Manager override.',
                    }),
                  )
                }
              >
                Force off
              </button>
              {entry.state === 'WEEKLY_OFF' && (
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    update((current) =>
                      setOverride(current, {
                        id: uid('o'),
                        date: selection.date,
                        employee_id: employee.id,
                        kind: 'WORK_ON_OFF',
                        note: 'Manager overrode the weekly off for coverage.',
                      }),
                    );
                    setNotice(
                      'Weekly off overridden. This is recorded as a manager decision and counted against fatigue.',
                    );
                  }}
                >
                  Work this off
                </button>
              )}
              {data.overrides.some(
                (o) => o.employee_id === employee.id && o.date === selection.date,
              ) && (
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  onClick={() => update((current) => clearDayOverrides(current, employee.id, selection.date))}
                >
                  Clear pin
                </button>
              )}
            </div>

            <Field label="Pin to a process" hint="Useful when someone covers a different brand for one day.">
              <select
                className="input"
                value={processChoice}
                onChange={(event) => setProcessChoice(event.target.value)}
              >
                <option value="">Select a process…</option>
                {data.brands.map((b) => (
                  <optgroup key={b.id} label={b.name}>
                    {data.processes
                      .filter((p) => p.brand_id === b.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </Field>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              disabled={!processChoice}
              onClick={() => {
                const chosen = data.processes.find((p) => p.id === processChoice);
                if (!chosen) return;
                update((current) =>
                  setOverride(current, {
                    id: uid('o'),
                    date: selection.date,
                    employee_id: employee.id,
                    kind: 'ASSIGN_BRAND',
                    brand_id: chosen.brand_id,
                    process_id: chosen.id,
                    note: 'Manager pinned this person to the process.',
                  }),
                );
                setNotice('Pinned. Check the brand column for knock-on effects.');
              }}
            >
              Pin assignment
            </button>
          </div>

          <div className="inspector__conflicts">
            <p className="inspector__label">Flags on this day</p>
            {dayConflicts.length ? (
              dayConflicts.map((conflict) => (
                <div key={conflict.id} className="mini-flag">
                  <Tag tone={conflict.severity}>{conflict.severity}</Tag>
                  <p>{conflict.title}</p>
                  <p className="mini-flag__cause">{conflict.root_cause}</p>
                </div>
              ))
            ) : (
              <p className="muted">No flags. This day is consistent with the rules.</p>
            )}
          </div>
        </div>
      )}

      {selection.kind === 'process' && process && cell && (
        <div className="inspector__body">
          <dl className="detail-list">
            <div>
              <dt>Brand</dt>
              <dd>{brand?.name ?? '—'}</dd>
            </div>
            <div>
              <dt>Calendar</dt>
              <dd>{brand ? RULE_LABEL[ruleFor(brand, process)] : '—'}</dd>
            </div>
            <div>
              <dt>This day</dt>
              <dd>
                {cell.operating ? (
                  <Tag tone={cell.assigned >= cell.required ? 'good' : 'critical'}>
                    {cell.assigned} of {cell.required} covered
                  </Tag>
                ) : (
                  <Tag tone="neutral">Closed — {cell.closed_reason}</Tag>
                )}
              </dd>
            </div>
            <div>
              <dt>Floor source</dt>
              <dd>
                {process.day_specific_min_headcount[selection.date] !== undefined
                  ? `Date override (${process.day_specific_min_headcount[selection.date]})`
                  : process.day_specific_min_headcount[weekdayOf(selection.date)] !== undefined
                    ? `${WEEKDAY_LABEL[weekdayOf(selection.date)]} override (${staffingFloor(
                        process,
                        selection.date,
                      )})`
                    : `Process default (${process.min_headcount_default})`}
              </dd>
            </div>
            <div>
              <dt>Covered by</dt>
              <dd>
                {cell.employee_ids.length
                  ? cell.employee_ids
                      .map((id) => employeeById.get(id)?.name ?? id)
                      .join(', ')
                  : 'Nobody'}
              </dd>
            </div>
          </dl>

          <div className="inspector__conflicts">
            <p className="inspector__label">Assigned people on this day</p>
            <ul className="person-list">
              {data.assignments
                .filter((a) => a.process_id === process.id)
                .map((assignment) => {
                  const person = employeeById.get(assignment.employee_id);
                  const personEntry = person
                    ? roster.entries.find(
                        (e) => e.employee_id === person.id && e.date === selection.date,
                      )
                    : undefined;
                  return (
                    <li key={assignment.id}>
                      <span>
                        {person?.name ?? assignment.employee_id}
                        {assignment.is_primary_owner && <em className="muted"> primary</em>}
                      </span>
                      <span className="muted">
                        {personEntry ? STATE_LABEL[personEntry.state] : 'not rostered'}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </div>

          {gapConflict && (
            <div className="inspector__conflicts">
              <p className="inspector__label">Suggested cover</p>
              {gapConflict.suggestions.length ? (
                gapConflict.suggestions.map((suggestion) => (
                  <div key={suggestion.employee_id} className="suggest-row">
                    <div>
                      <strong>{employeeById.get(suggestion.employee_id)?.name}</strong>
                      {suggestion.score !== undefined && (
                        <span className="suggest-row__score mono">{suggestion.score}</span>
                      )}
                      <p className="muted">{suggestion.reason}</p>
                      {suggestion.score_parts && (
                        <p className="suggest-row__parts muted small">
                          {suggestion.score_parts.join(' · ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn--sm btn--primary"
                      onClick={() => assign(suggestion.employee_id)}
                    >
                      Assign
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted">
                  Nobody is free this day. Approve a swap, relax the floor, or move the leave.
                </p>
              )}
            </div>
          )}

          <p className="inspector__hint">
            A pinned assignment counts for every process that person is trained on in the brand, plus
            the one you pin. It survives regeneration until you clear it.
          </p>
        </div>
      )}

      {dayConflicts.length > 0 && selection.kind === 'process' && (
        <div className="inspector__conflicts">
          {dayConflicts.map((conflict) => (
            <div key={conflict.id} className="mini-flag">
              <Tag tone={conflict.severity}>{conflict.severity}</Tag>
              <p>{conflict.title}</p>
              <p className="mini-flag__cause">{conflict.root_cause}</p>
            </div>
          ))}
        </div>
      )}

      {selection.kind === 'employee' && entry?.state && (
        <p className="inspector__hint">
          {TIME_OFF_LABEL.PLANNED_LEAVE} and comp off are hard blocks. Pending requests are not
          enforced until approved.
        </p>
      )}
    </aside>
  );
}
