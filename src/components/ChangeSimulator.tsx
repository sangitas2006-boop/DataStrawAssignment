import { useEffect, useMemo, useState } from 'react';
import type { AppData, Roster } from '../types';
import { monthDates, shiftMonth } from '../engine/calendar';
import { generateRoster } from '../engine/scheduler';
import { useStore } from '../store/store';
import { applyDraftChange, type DraftAction, type DraftChange } from '../store/actions';
import { Field, Tag } from './ui';

const ACTIONS: Array<{ value: DraftAction; label: string }> = [
  { value: 'PLANNED_LEAVE', label: 'Approved planned leave' },
  { value: 'COMP_OFF', label: 'Comp off' },
  { value: 'UNAVAILABLE', label: 'Mark unavailable' },
  { value: 'FORCE_OFF', label: 'Force day off (pin)' },
  { value: 'ASSIGN_BRAND', label: 'Assign to a brand' },
];

export function ChangeSimulator({
  data,
  roster,
  month,
}: {
  data: AppData;
  roster: Roster;
  month: string;
}) {
  const { update } = useStore();
  const dates = monthDates(month);
  /** Leave may legitimately end in the next month; the simulator allows it. */
  const nextMonthDates = monthDates(shiftMonth(month, 1));
  const lastEditable = nextMonthDates[nextMonthDates.length - 1];
  const [employeeId, setEmployeeId] = useState(data.employees[0]?.id ?? '');
  const [startDate, setStartDate] = useState(dates[0]);
  const [endDate, setEndDate] = useState(dates[0]);
  const [action, setAction] = useState<DraftAction>('PLANNED_LEAVE');
  const [brandId, setBrandId] = useState(data.brands[0]?.id ?? '');
  const [processId, setProcessId] = useState('');
  const [applied, setApplied] = useState('');

  useEffect(() => {
    setStartDate(dates[0]);
    setEndDate(dates[0]);
    setApplied('');
  }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  const change: DraftChange = useMemo(
    () => ({
      employee_id: employeeId,
      start_date: startDate,
      end_date: endDate >= startDate ? endDate : startDate,
      action,
      brand_id: brandId,
      process_id: processId || undefined,
    }),
    [employeeId, startDate, endDate, action, brandId, processId],
  );

  const impact = useMemo(() => {
    if (!employeeId) return null;
    const draft = generateRoster(applyDraftChange(data, change), month);
    const known = new Set(roster.conflicts.map((c) => c.id));
    const added = draft.conflicts.filter((c) => !known.has(c.id));
    const removed = roster.conflicts.filter(
      (c) => !draft.conflicts.some((d) => d.id === c.id),
    );
    return { draft, added, removed };
  }, [data, change, month, roster.conflicts, employeeId]);

  const person = data.employees.find((e) => e.id === employeeId);
  const processOptions = data.processes.filter((p) => p.brand_id === brandId);

  return (
    <section className="panel simulator">
      <header className="panel__head">
        <div>
          <h2 className="panel__title">Change simulator</h2>
          <p className="panel__sub">
            Every edit is re-solved against the whole month before you commit it.
          </p>
        </div>
        {impact && (
          <div className="simulator__delta">
            <Tag
              tone={
                impact.draft.stats.blocker_count > roster.stats.blocker_count
                  ? 'critical'
                  : 'good'
              }
            >
              {impact.draft.stats.blocker_count - roster.stats.blocker_count >= 0 ? '+' : ''}
              {impact.draft.stats.blocker_count - roster.stats.blocker_count} blocking
            </Tag>
            <Tag
              tone={
                impact.draft.stats.warning_count > roster.stats.warning_count
                  ? 'warning'
                  : 'neutral'
              }
            >
              {impact.draft.stats.warning_count - roster.stats.warning_count >= 0 ? '+' : ''}
              {impact.draft.stats.warning_count - roster.stats.warning_count} warning
            </Tag>
            <Tag
              tone={
                impact.draft.stats.max_consecutive_days > roster.stats.max_consecutive_days
                  ? 'warning'
                  : 'neutral'
              }
            >
              longest run {impact.draft.stats.max_consecutive_days} d
            </Tag>
          </div>
        )}
      </header>

      <div className="panel__body">
        <div className="simulator__form">
          <Field label="Person">
            <select
              className="input"
              value={employeeId}
              onChange={(event) => {
                setEmployeeId(event.target.value);
                setApplied('');
              }}
            >
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Change">
            <select
              className="input"
              value={action}
              onChange={(event) => setAction(event.target.value as DraftAction)}
            >
              {ACTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input
              type="date"
              className="input"
              min={dates[0]}
              max={lastEditable}
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              className="input"
              min={dates[0]}
              max={lastEditable}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </Field>
          {action === 'ASSIGN_BRAND' && (
            <>
              <Field label="Brand">
                <select
                  className="input"
                  value={brandId}
                  onChange={(event) => {
                    setBrandId(event.target.value);
                    setProcessId('');
                  }}
                >
                  {data.brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Process">
                <select
                  className="input"
                  value={processId}
                  onChange={(event) => setProcessId(event.target.value)}
                >
                  <option value="">Whole brand</option>
                  {processOptions.map((process) => (
                    <option key={process.id} value={process.id}>
                      {process.name}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
        </div>

        {impact && (
          <div className="simulator__impact">
            <p className="simulator__summary">
              <strong>{person?.name}</strong> · {ACTIONS.find((a) => a.value === action)?.label} ·{' '}
              {startDate === change.end_date ? startDate : `${startDate} → ${change.end_date}`}
              <span className="muted">
                {' '}
                — coverage {impact.draft.stats.coverage_rate.toFixed(1)}% vs{' '}
                {roster.stats.coverage_rate.toFixed(1)}% now
              </span>
            </p>
            {impact.added.length === 0 && impact.removed.length === 0 && (
              <p className="muted">No change to the flag list. Safe to apply.</p>
            )}
            {impact.added.length > 0 && (
              <ul className="impact-list impact-list--added">
                {impact.added.slice(0, 4).map((conflict) => (
                  <li key={conflict.id}>
                    <Tag tone={conflict.severity}>{conflict.severity}</Tag> {conflict.title}
                  </li>
                ))}
              </ul>
            )}
            {impact.removed.length > 0 && (
              <ul className="impact-list impact-list--removed">
                {impact.removed.slice(0, 4).map((conflict) => (
                  <li key={conflict.id}>
                    <Tag tone="good">resolved</Tag> {conflict.title}
                  </li>
                ))}
              </ul>
            )}
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  update((current) => applyDraftChange(current, change));
                  setApplied('Applied. The month has been re-solved.');
                }}
              >
                Apply change
              </button>
              <span className="muted">{applied}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
