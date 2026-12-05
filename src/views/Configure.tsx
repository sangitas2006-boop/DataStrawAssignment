import { useState } from 'react';
import type {
  AppData,
  Assignment,
  Brand,
  Employee,
  Holiday,
  OperatingRule,
  Pod,
  Process,
  TimeOffEntry,
  TimeOffStatus,
  TimeOffType,
} from '../types';
import {
  RULE_LABEL,
  TIME_OFF_LABEL,
  WEEKDAYS,
  WEEKDAY_LABEL,
} from '../types';
import { useStore } from '../store/store';
import { addTimeOff, clearMonthOverrides, removeTimeOff } from '../store/actions';
import { todayIso } from '../engine/calendar';
import { downloadText, uid } from '../lib/utils';
import { Field, Panel, Tag } from '../components/ui';
import { cx } from '../lib/utils';

type TabKey =
  | 'people'
  | 'pods'
  | 'brands'
  | 'processes'
  | 'assignments'
  | 'timeoff'
  | 'holidays'
  | 'data';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'people', label: 'People' },
  { key: 'pods', label: 'Pods' },
  { key: 'brands', label: 'Brands' },
  { key: 'processes', label: 'Processes' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'timeoff', label: 'Time off' },
  { key: 'holidays', label: 'Holidays' },
  { key: 'data', label: 'Data' },
];

const OPERATING_RULES: OperatingRule[] = [
  '365_DAYS',
  'DAILY_EXCEPT_HOLIDAYS',
  'MON_TO_SAT_EXCEPT_HOLIDAYS',
];

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

function parseFloors(text: string): Record<string, number> {
  const result: Record<string, number> = {};
  for (const part of text.split(',')) {
    const [key, raw] = part.split('=').map((piece) => piece.trim());
    if (!key || !raw) continue;
    const value = Number(raw);
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(value)) result[key] = value;
  }
  return result;
}

function formatFloors(map: Record<string, number>): string {
  return Object.entries(map)
    .filter(([key]) => /^\d{4}-\d{2}-\d{2}$/.test(key))
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');
}

export function ConfigureView({ month }: { data: AppData; month: string }) {
  const [tab, setTab] = useState<TabKey>('people');
  return (
    <div className="configure-view">
      <section className="view-toolbar">
        <div className="seg seg--wrap" role="group" aria-label="Configuration section">
          {TABS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              className={cx('seg__btn', tab === entry.key && 'is-active')}
              onClick={() => setTab(entry.key)}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <span className="muted small">Every change recalculates the roster immediately.</span>
      </section>

      {tab === 'people' && <PeopleTab />}
      {tab === 'pods' && <PodsTab />}
      {tab === 'brands' && <BrandsTab />}
      {tab === 'processes' && <ProcessesTab />}
      {tab === 'assignments' && <AssignmentsTab />}
      {tab === 'timeoff' && <TimeOffTab />}
      {tab === 'holidays' && <HolidaysTab />}
      {tab === 'data' && <DataTab month={month} />}
    </div>
  );
}

function PeopleTab() {
  const { data, update } = useStore();
  const [draft, setDraft] = useState<Employee | null>(null);
  const [error, setError] = useState('');

  const startNew = () => {
    setError('');
    setDraft({
      id: uid('e'),
      name: '',
      pod_id: data.pods[0]?.id ?? '',
      role: '',
      default_weekly_offs: ['SUN'],
      preferences: { preferred_off_days: [], notes: '' },
      status: 'ACTIVE',
      joined_on: null,
      left_on: null,
    });
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setError('A name is required.');
      return;
    }
    if (!draft.pod_id) {
      setError('Every person belongs to a pod.');
      return;
    }
    update((current) => ({
      ...current,
      employees: upsert(current.employees, { ...draft, name: draft.name.trim() }),
    }));
    setDraft(null);
    setError('');
  };

  const remove = (employee: Employee) => {
    if (!window.confirm(`Remove ${employee.name}, their assignments, time off and pins?`)) return;
    update((current) => ({
      ...current,
      employees: current.employees.filter((e) => e.id !== employee.id),
      assignments: current.assignments.filter((a) => a.employee_id !== employee.id),
      timeOff: current.timeOff.filter((t) => t.employee_id !== employee.id),
      overrides: current.overrides.filter((o) => o.employee_id !== employee.id),
      pods: current.pods.map((pod) =>
        pod.lead_employee_id === employee.id ? { ...pod, lead_employee_id: null } : pod,
      ),
    }));
  };

  return (
    <Panel
      title="People"
      subtitle={`${data.employees.length} records. Weekly offs are a hard constraint.`}
      actions={
        <button type="button" className="btn btn--primary btn--sm" onClick={startNew}>
          Add person
        </button>
      }
      flush
    >
      {draft && (
        <div className="editor">
          <div className="editor__grid">
            <Field label="Name">
              <input
                className="input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="e.g. Nandini Verma"
              />
            </Field>
            <Field label="Role">
              <input
                className="input"
                value={draft.role}
                onChange={(event) => setDraft({ ...draft, role: event.target.value })}
                placeholder="Brand executive · Brand"
              />
            </Field>
            <Field label="Pod">
              <select
                className="input"
                value={draft.pod_id}
                onChange={(event) => setDraft({ ...draft, pod_id: event.target.value })}
              >
                <option value="">Unassigned</option>
                {data.pods.map((pod) => (
                  <option key={pod.id} value={pod.id}>
                    {pod.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                className="input"
                value={draft.status}
                onChange={(event) =>
                  setDraft({ ...draft, status: event.target.value as Employee['status'] })
                }
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Field>
            <Field label="Joins on" hint="Optional. Not rostered before this date.">
              <input
                type="date"
                className="input"
                value={draft.joined_on ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, joined_on: event.target.value || null })
                }
              />
            </Field>
            <Field label="Leaves on" hint="Optional. Not rostered after this date.">
              <input
                type="date"
                className="input"
                value={draft.left_on ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, left_on: event.target.value || null })
                }
              />
            </Field>
            <Field label="Fixed weekly offs" hint="Blocks work on those weekdays." wide>
              <div className="chips">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={cx('chip', draft.default_weekly_offs.includes(day) && 'is-on')}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        default_weekly_offs: toggle(draft.default_weekly_offs, day),
                      })
                    }
                  >
                    {WEEKDAY_LABEL[day]}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Preferred off days" hint="Soft only — never blocks coverage." wide>
              <div className="chips">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={cx(
                      'chip chip--soft',
                      draft.preferences.preferred_off_days.includes(day) && 'is-on',
                    )}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        preferences: {
                          ...draft.preferences,
                          preferred_off_days: toggle(draft.preferences.preferred_off_days, day),
                        },
                      })
                    }
                  >
                    {WEEKDAY_LABEL[day]}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Notes" wide>
              <input
                className="input"
                value={draft.preferences.notes}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    preferences: { ...draft.preferences, notes: event.target.value },
                  })
                }
                placeholder="School run, health restriction, anything the planner should know"
              />
            </Field>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={save}>
              Save person
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <table className="table config-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Pod</th>
            <th>Role</th>
            <th>Weekly offs</th>
            <th>Preferences</th>
            <th>Employed</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.employees.map((employee) => (
            <tr key={employee.id}>
              <td>{employee.name}</td>
              <td className="small">{data.pods.find((p) => p.id === employee.pod_id)?.name ?? '—'}</td>
              <td className="small muted">{employee.role}</td>
              <td className="small">
                {employee.default_weekly_offs.map((d) => WEEKDAY_LABEL[d]).join(', ') || '—'}
              </td>
              <td className="small muted">
                {employee.preferences.preferred_off_days.map((d) => WEEKDAY_LABEL[d]).join(', ') || '—'}
              </td>
              <td className="small mono">
                {employee.joined_on || employee.left_on
                  ? `${employee.joined_on ?? '—'} → ${employee.left_on ?? '—'}`
                  : '—'}
              </td>
              <td>
                <Tag tone={employee.status === 'ACTIVE' ? 'good' : 'neutral'}>
                  {employee.status.toLowerCase()}
                </Tag>
              </td>
              <td className="row-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => {
                    setDraft(employee);
                    setError('');
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => remove(employee)}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function PodsTab() {
  const { data, update } = useStore();
  const [draft, setDraft] = useState<Pod | null>(null);
  const [error, setError] = useState('');

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setError('A pod needs a name.');
      return;
    }
    update((current) => ({ ...current, pods: upsert(current.pods, draft) }));
    setDraft(null);
    setError('');
  };

  const remove = (pod: Pod) => {
    if (data.brands.some((brand) => brand.pod_id === pod.id)) {
      setError('Move or delete the brands in this pod first.');
      return;
    }
    if (data.employees.some((employee) => employee.pod_id === pod.id)) {
      setError('Move the people in this pod first.');
      return;
    }
    update((current) => ({ ...current, pods: current.pods.filter((p) => p.id !== pod.id) }));
  };

  return (
    <Panel
      title="Pods"
      subtitle="A pod owns brands and provides the first pool of cover."
      actions={
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() =>
            setDraft({ id: uid('pod'), name: '', lead_employee_id: null })
          }
        >
          Add pod
        </button>
      }
      flush
    >
      {draft && (
        <div className="editor">
          <div className="editor__grid">
            <Field label="Pod name">
              <input
                className="input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </Field>
            <Field label="Pod lead">
              <select
                className="input"
                value={draft.lead_employee_id ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, lead_employee_id: event.target.value || null })
                }
              >
                <option value="">No lead</option>
                {data.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={save}>
              Save pod
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && !draft && <p className="form-error">{error}</p>}
      <table className="table config-table">
        <thead>
          <tr>
            <th>Pod</th>
            <th>Lead</th>
            <th className="num">People</th>
            <th className="num">Brands</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.pods.map((pod) => (
            <tr key={pod.id}>
              <td>{pod.name}</td>
              <td className="small">
                {data.employees.find((e) => e.id === pod.lead_employee_id)?.name ?? '—'}
              </td>
              <td className="num mono">
                {data.employees.filter((e) => e.pod_id === pod.id).length}
              </td>
              <td className="num mono">{data.brands.filter((b) => b.pod_id === pod.id).length}</td>
              <td className="row-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => setDraft(pod)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => remove(pod)}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function BrandsTab() {
  const { data, update } = useStore();
  const [draft, setDraft] = useState<Brand | null>(null);
  const [error, setError] = useState('');

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.code.trim()) {
      setError('Name and a short code are required.');
      return;
    }
    update((current) => ({
      ...current,
      brands: upsert(current.brands, { ...draft, code: draft.code.toUpperCase().slice(0, 4) }),
    }));
    setDraft(null);
    setError('');
  };

  const remove = (brand: Brand) => {
    if (!window.confirm(`Delete ${brand.name}, its processes and assignments?`)) return;
    const processIds = data.processes
      .filter((process) => process.brand_id === brand.id)
      .map((process) => process.id);
    update((current) => ({
      ...current,
      brands: current.brands.filter((b) => b.id !== brand.id),
      processes: current.processes.filter((p) => p.brand_id !== brand.id),
      assignments: current.assignments.filter(
        (assignment) => !processIds.includes(assignment.process_id),
      ),
      overrides: current.overrides.filter(
        (override) => override.brand_id !== brand.id && !processIds.includes(override.process_id ?? ''),
      ),
      holidays: current.holidays.map((holiday) => ({
        ...holiday,
        applies_to_brand_ids: holiday.applies_to_brand_ids.filter((id) => id !== brand.id),
      })),
    }));
  };

  return (
    <Panel
      title="Brands"
      subtitle="The operating calendar lives here; processes may override it."
      actions={
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() =>
            setDraft({
              id: uid('br'),
              name: '',
              code: '',
              operating_rule: 'MON_TO_SAT_EXCEPT_HOLIDAYS',
              pod_id: data.pods[0]?.id ?? '',
              rule_changes: [],
            })
          }
        >
          Add brand
        </button>
      }
      flush
    >
      {draft && (
        <div className="editor">
          <div className="editor__grid">
            <Field label="Brand name">
              <input
                className="input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </Field>
            <Field label="Code" hint="Three or four letters, shown in the grid.">
              <input
                className="input mono"
                maxLength={4}
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Operating calendar">
              <select
                className="input"
                value={draft.operating_rule}
                onChange={(event) =>
                  setDraft({ ...draft, operating_rule: event.target.value as OperatingRule })
                }
              >
                {OPERATING_RULES.map((rule) => (
                  <option key={rule} value={rule}>
                    {RULE_LABEL[rule]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Owning pod">
              <select
                className="input"
                value={draft.pod_id}
                onChange={(event) => setDraft({ ...draft, pod_id: event.target.value })}
              >
                {data.pods.map((pod) => (
                  <option key={pod.id} value={pod.id}>
                    {pod.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Mid-month rule changes"
              hint="Applies from the date onwards. Earlier days keep the base calendar."
              wide
            >
              <div className="rule-change-editor">
                {(draft.rule_changes ?? []).map((change) => (
                  <div key={change.id} className="rule-change-row">
                    <input
                      type="date"
                      className="input input--sm"
                      value={change.from_date}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          rule_changes: (draft.rule_changes ?? []).map((entry) =>
                            entry.id === change.id
                              ? { ...entry, from_date: event.target.value }
                              : entry,
                          ),
                        })
                      }
                    />
                    <select
                      className="input input--sm"
                      value={change.operating_rule}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          rule_changes: (draft.rule_changes ?? []).map((entry) =>
                            entry.id === change.id
                              ? { ...entry, operating_rule: event.target.value as OperatingRule }
                              : entry,
                          ),
                        })
                      }
                    >
                      {OPERATING_RULES.map((rule) => (
                        <option key={rule} value={rule}>
                          {RULE_LABEL[rule]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          rule_changes: (draft.rule_changes ?? []).filter(
                            (entry) => entry.id !== change.id,
                          ),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      rule_changes: [
                        ...(draft.rule_changes ?? []),
                        {
                          id: uid('rc'),
                          from_date: todayIso(),
                          operating_rule: draft.operating_rule,
                          note: '',
                        },
                      ],
                    })
                  }
                >
                  Add dated change
                </button>
              </div>
            </Field>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={save}>
              Save brand
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <table className="table config-table">
        <thead>
          <tr>
            <th>Brand</th>
            <th>Calendar</th>
            <th>Pod</th>
            <th className="num">Processes</th>
            <th className="num">People</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.brands.map((brand) => {
            const people = new Set(
              data.assignments.filter((a) => a.brand_id === brand.id).map((a) => a.employee_id),
            );
            return (
              <tr key={brand.id}>
                <td>
                  <span className="brand-name">
                    <span className="brand-code">{brand.code}</span>
                    <span>{brand.name}</span>
                  </span>
                </td>
                <td className="small muted">
                  {RULE_LABEL[brand.operating_rule]}
                  {(brand.rule_changes ?? []).length > 0 && (
                    <span className="block">
                      {(brand.rule_changes ?? []).length} dated change
                      {(brand.rule_changes ?? []).length === 1 ? '' : 's'}
                    </span>
                  )}
                </td>
                <td className="small">
                  {data.pods.find((p) => p.id === brand.pod_id)?.name ?? '—'}
                </td>
                <td className="num mono">
                  {data.processes.filter((p) => p.brand_id === brand.id).length}
                </td>
                <td className="num mono">{people.size}</td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => setDraft(brand)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => remove(brand)}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function ProcessesTab() {
  const { data, update } = useStore();
  const [draft, setDraft] = useState<Process | null>(null);
  const [floorText, setFloorText] = useState('');
  const [error, setError] = useState('');

  const startNew = () => {
    setError('');
    setFloorText('');
    setDraft({
      id: uid('pr'),
      brand_id: data.brands[0]?.id ?? '',
      name: '',
      operating_rule_override: null,
      min_headcount_default: 1,
      day_specific_min_headcount: {},
    });
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setError('A process name is required.');
      return;
    }
    if (!draft.brand_id) {
      setError('Pick the brand this process belongs to.');
      return;
    }
    const weekdayFloors: Record<string, number> = {};
    for (const day of WEEKDAYS) {
      const value = draft.day_specific_min_headcount[day];
      if (typeof value === 'number' && Number.isFinite(value)) weekdayFloors[day] = value;
    }
    update((current) => ({
      ...current,
      processes: upsert(current.processes, {
        ...draft,
        name: draft.name.trim(),
        day_specific_min_headcount: { ...weekdayFloors, ...parseFloors(floorText) },
      }),
    }));
    setDraft(null);
    setError('');
  };

  const remove = (process: Process) => {
    if (!window.confirm(`Delete ${process.name} and its assignments?`)) return;
    update((current) => ({
      ...current,
      processes: current.processes.filter((p) => p.id !== process.id),
      assignments: current.assignments.filter((a) => a.process_id !== process.id),
      overrides: current.overrides.filter((o) => o.process_id !== process.id),
    }));
  };

  return (
    <Panel
      title="Processes"
      subtitle="Staffing floor, calendar override and per-weekday or per-date minima."
      actions={
        <button type="button" className="btn btn--primary btn--sm" onClick={startNew}>
          Add process
        </button>
      }
      flush
    >
      {draft && (
        <div className="editor">
          <div className="editor__grid">
            <Field label="Brand">
              <select
                className="input"
                value={draft.brand_id}
                onChange={(event) => setDraft({ ...draft, brand_id: event.target.value })}
              >
                {data.brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Process name">
              <input
                className="input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Customer Service"
              />
            </Field>
            <Field label="Calendar override">
              <select
                className="input"
                value={draft.operating_rule_override ?? ''}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    operating_rule_override: (event.target.value || null) as OperatingRule | null,
                  })
                }
              >
                <option value="">Inherit from brand</option>
                {OPERATING_RULES.map((rule) => (
                  <option key={rule} value={rule}>
                    {RULE_LABEL[rule]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Default floor">
              <input
                type="number"
                min={0}
                className="input mono"
                value={draft.min_headcount_default}
                onChange={(event) =>
                  setDraft({ ...draft, min_headcount_default: Number(event.target.value) })
                }
              />
            </Field>
            <Field
              label="Weekday floors"
              hint="Blank means use the default. 0 closes the process that weekday."
              wide
            >
              <div className="floor-grid">
                {WEEKDAYS.map((day) => (
                  <label key={day} className="floor-grid__cell">
                    <span>{WEEKDAY_LABEL[day]}</span>
                    <input
                      type="number"
                      min={0}
                      className="input input--sm mono"
                      value={draft.day_specific_min_headcount[day] ?? ''}
                      onChange={(event) => {
                        const next = { ...draft.day_specific_min_headcount };
                        if (event.target.value === '') delete next[day];
                        else next[day] = Number(event.target.value);
                        setDraft({ ...draft, day_specific_min_headcount: next });
                      }}
                    />
                  </label>
                ))}
              </div>
            </Field>
            <Field
              label="Date-specific floors"
              hint="Optional: 2026-12-31=2, 2027-01-01=3"
              wide
            >
              <input
                className="input mono"
                value={floorText}
                onChange={(event) => setFloorText(event.target.value)}
                placeholder="2026-12-31=2"
              />
            </Field>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={save}>
              Save process
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <table className="table config-table">
        <thead>
          <tr>
            <th>Brand</th>
            <th>Process</th>
            <th>Calendar</th>
            <th className="num">Floor</th>
            <th>Overrides</th>
            <th className="num">Assigned</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {data.processes.map((process) => {
            const brand = data.brands.find((b) => b.id === process.brand_id);
            const weekdayOverrides = WEEKDAYS.filter(
              (day) => process.day_specific_min_headcount[day] !== undefined,
            );
            const dateOverrides = Object.keys(process.day_specific_min_headcount).filter((key) =>
              /^\d{4}-\d{2}-\d{2}$/.test(key),
            );
            return (
              <tr key={process.id}>
                <td className="small">{brand?.name ?? '—'}</td>
                <td>{process.name}</td>
                <td className="small muted">
                  {process.operating_rule_override
                    ? `Override: ${RULE_LABEL[process.operating_rule_override]}`
                    : 'Brand calendar'}
                </td>
                <td className="num mono">{process.min_headcount_default}</td>
                <td className="small muted">
                  {weekdayOverrides.length
                    ? weekdayOverrides
                        .map((day) => `${day} ${process.day_specific_min_headcount[day]}`)
                        .join(' · ')
                    : '—'}
                  {dateOverrides.length > 0 && (
                    <span className="block">{formatFloors(process.day_specific_min_headcount)}</span>
                  )}
                </td>
                <td className="num mono">
                  {data.assignments.filter((a) => a.process_id === process.id).length}
                </td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => {
                      setDraft(process);
                      setFloorText(formatFloors(process.day_specific_min_headcount));
                      setError('');
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => remove(process)}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function AssignmentsTab() {
  const { data, update } = useStore();
  const [employeeId, setEmployeeId] = useState(data.employees[0]?.id ?? '');
  const [brandId, setBrandId] = useState(data.brands[0]?.id ?? '');
  const [processId, setProcessId] = useState(
    data.processes.find((p) => p.brand_id === (data.brands[0]?.id ?? ''))?.id ?? '',
  );
  const [primary, setPrimary] = useState(false);
  const [error, setError] = useState('');

  const processOptions = data.processes.filter((process) => process.brand_id === brandId);

  const add = () => {
    if (!employeeId || !processId) {
      setError('Pick a person and a process.');
      return;
    }
    if (
      data.assignments.some(
        (assignment) =>
          assignment.employee_id === employeeId && assignment.process_id === processId,
      )
    ) {
      setError('That person is already assigned to this process.');
      return;
    }
    const assignment: Assignment = {
      id: uid('a'),
      employee_id: employeeId,
      brand_id: brandId,
      process_id: processId,
      is_primary_owner: primary,
    };
    update((current) => ({ ...current, assignments: [...current.assignments, assignment] }));
    setError('');
  };

  const remove = (assignment: Assignment) => {
    update((current) => ({
      ...current,
      assignments: current.assignments.filter((a) => a.id !== assignment.id),
    }));
  };

  return (
    <Panel
      title="Assignments"
      subtitle="Primary owners are preferred by the solver; backups are the cover chain."
    >
      <div className="editor editor--inline">
        <div className="editor__grid">
          <Field label="Person">
            <select
              className="input"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Brand">
            <select
              className="input"
              value={brandId}
              onChange={(event) => {
                setBrandId(event.target.value);
                const first = data.processes.find((p) => p.brand_id === event.target.value);
                setProcessId(first?.id ?? '');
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
              <option value="">Select…</option>
              {processOptions.map((process) => (
                <option key={process.id} value={process.id}>
                  {process.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Primary owner">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={primary}
                onChange={(event) => setPrimary(event.target.checked)}
              />
              <span>This person owns the process</span>
            </label>
          </Field>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn btn--primary btn--sm" onClick={add}>
            Add assignment
          </button>
        </div>
      </div>

      <table className="table config-table">
        <thead>
          <tr>
            <th>Person</th>
            <th>Brand</th>
            <th>Process</th>
            <th>Role</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {[...data.assignments]
            .sort((a, b) => a.brand_id.localeCompare(b.brand_id) || a.process_id.localeCompare(b.process_id))
            .map((assignment) => (
              <tr key={assignment.id}>
                <td>{data.employees.find((e) => e.id === assignment.employee_id)?.name ?? '—'}</td>
                <td className="small">
                  {data.brands.find((b) => b.id === assignment.brand_id)?.name ?? '—'}
                </td>
                <td className="small">
                  {data.processes.find((p) => p.id === assignment.process_id)?.name ?? '—'}
                </td>
                <td>
                  <Tag tone={assignment.is_primary_owner ? 'good' : 'neutral'}>
                    {assignment.is_primary_owner ? 'primary' : 'backup'}
                  </Tag>
                </td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => remove(assignment)}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="panel__footnote">
        {data.assignments.length} assignments ·{' '}
        {new Set(data.assignments.map((a) => a.employee_id)).size} people assigned to at least one
        process. A process without an assignment shows up as a critical flag.
      </p>
    </Panel>
  );
}

function TimeOffTab() {
  const { data, update } = useStore();
  const [employeeId, setEmployeeId] = useState(data.employees[0]?.id ?? '');
  const [type, setType] = useState<TimeOffType>('PLANNED_LEAVE');
  const [start, setStart] = useState(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`);
  const [end, setEnd] = useState(start);
  const [status, setStatus] = useState<TimeOffStatus>('APPROVED');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    if (!start || !end) {
      setError('Both dates are required.');
      return;
    }
    if (end < start) {
      setError('The end date is before the start date.');
      return;
    }
    update((current) =>
      addTimeOff(current, {
        employee_id: employeeId,
        type,
        start_date: start,
        end_date: end,
        status,
        note,
      }),
    );
    setNote('');
    setError('');
  };

  return (
    <Panel
      title="Time off"
      subtitle="Approved entries block work. Pending entries are surfaced but not enforced."
    >
      <div className="editor editor--inline">
        <div className="editor__grid">
          <Field label="Person">
            <select
              className="input"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <select
              className="input"
              value={type}
              onChange={(event) => setType(event.target.value as TimeOffType)}
            >
              {(Object.keys(TIME_OFF_LABEL) as TimeOffType[]).map((key) => (
                <option key={key} value={key}>
                  {TIME_OFF_LABEL[key]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input
              type="date"
              className="input"
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                if (end < event.target.value) setEnd(event.target.value);
              }}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              className="input"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </Field>
          <Field label="Status">
            <select
              className="input"
              value={status}
              onChange={(event) => setStatus(event.target.value as TimeOffStatus)}
            >
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending</option>
            </select>
          </Field>
          <Field label="Note">
            <input
              className="input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional context"
            />
          </Field>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn btn--primary btn--sm" onClick={add}>
            Add time off
          </button>
        </div>
      </div>

      <table className="table config-table">
        <thead>
          <tr>
            <th>Person</th>
            <th>Type</th>
            <th>Dates</th>
            <th>Status</th>
            <th>Note</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {[...data.timeOff]
            .sort((a, b) => a.start_date.localeCompare(b.start_date))
            .map((entry: TimeOffEntry) => (
              <tr key={entry.id}>
                <td>{data.employees.find((e) => e.id === entry.employee_id)?.name ?? '—'}</td>
                <td className="small">{TIME_OFF_LABEL[entry.type]}</td>
                <td className="small mono">
                  {entry.start_date}
                  {entry.end_date !== entry.start_date && ` → ${entry.end_date}`}
                </td>
                <td>
                  <Tag tone={entry.status === 'APPROVED' ? 'good' : 'warning'}>
                    {entry.status.toLowerCase()}
                  </Tag>
                </td>
                <td className="small muted">{entry.note || '—'}</td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() => update((current) => removeTimeOff(current, entry.id))}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </Panel>
  );
}

function HolidaysTab() {
  const { data, update } = useStore();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [global, setGlobal] = useState(true);
  const [brandIds, setBrandIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  const add = () => {
    if (!date || !name.trim()) {
      setError('A date and a name are required.');
      return;
    }
    const holiday: Holiday = {
      id: uid('h'),
      date,
      name: name.trim(),
      applies_to_brand_ids: global ? [] : brandIds,
    };
    update((current) => ({ ...current, holidays: [...current.holidays, holiday] }));
    setName('');
    setDate('');
    setError('');
  };

  return (
    <Panel
      title="Public holidays"
      subtitle="365-day processes keep working; everything else closes."
    >
      <div className="editor editor--inline">
        <div className="editor__grid">
          <Field label="Date">
            <input
              type="date"
              className="input"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field label="Name">
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Founders' Day"
            />
          </Field>
          <Field label="Applies to" wide>
            <div className="chips">
              <button
                type="button"
                className={cx('chip', global && 'is-on')}
                onClick={() => setGlobal(true)}
              >
                All brands
              </button>
              <button
                type="button"
                className={cx('chip', !global && 'is-on')}
                onClick={() => setGlobal(false)}
              >
                Selected brands
              </button>
            </div>
            {!global && (
              <div className="chips">
                {data.brands.map((brand) => (
                  <button
                    key={brand.id}
                    type="button"
                    className={cx('chip chip--soft', brandIds.includes(brand.id) && 'is-on')}
                    onClick={() => setBrandIds(toggle(brandIds, brand.id))}
                  >
                    {brand.name}
                  </button>
                ))}
              </div>
            )}
          </Field>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn btn--primary btn--sm" onClick={add}>
            Add holiday
          </button>
        </div>
      </div>

      <table className="table config-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Name</th>
            <th>Applies to</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {[...data.holidays]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((holiday) => (
              <tr key={holiday.id}>
                <td className="mono small">{holiday.date}</td>
                <td>{holiday.name}</td>
                <td className="small muted">
                  {holiday.applies_to_brand_ids.length
                    ? holiday.applies_to_brand_ids
                        .map((id) => data.brands.find((b) => b.id === id)?.name ?? id)
                        .join(', ')
                    : 'All brands'}
                </td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs"
                    onClick={() =>
                      update((current) => ({
                        ...current,
                        holidays: current.holidays.filter((h) => h.id !== holiday.id),
                      }))
                    }
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </Panel>
  );
}

function DataTab({ month }: { month: string }) {
  const { data, replace, reset, update } = useStore();
  const [message, setMessage] = useState('');

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      replace(parsed as AppData);
      setMessage('Imported. The roster was rebuilt from the new data.');
    } catch {
      setMessage('That file could not be read as a Rota Desk export.');
    }
  };

  return (
    <div className="data-tab">
      <Panel title="Backup and hand-off" subtitle="The whole workspace is one JSON document.">
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--sm"
            onClick={() =>
              downloadText(
                `rota-desk-${month}.json`,
                JSON.stringify(data, null, 2),
                'application/json',
              )
            }
          >
            Export JSON
          </button>
          <label className="btn btn--sm filebtn">
            Import JSON
            <input
              type="file"
              accept="application/json"
              onChange={(event) => {
                void importFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => {
              update((current) => clearMonthOverrides(current, month));
              setMessage(`Cleared pins for ${month}.`);
            }}
          >
            Clear this month's pins
          </button>
        </div>
        {message && <p className="inspector__notice">{message}</p>}
        <dl className="detail-list detail-list--wide">
          <div>
            <dt>People</dt>
            <dd>{data.employees.length}</dd>
          </div>
          <div>
            <dt>Pods</dt>
            <dd>{data.pods.length}</dd>
          </div>
          <div>
            <dt>Brands</dt>
            <dd>{data.brands.length}</dd>
          </div>
          <div>
            <dt>Processes</dt>
            <dd>{data.processes.length}</dd>
          </div>
          <div>
            <dt>Assignments</dt>
            <dd>{data.assignments.length}</dd>
          </div>
          <div>
            <dt>Time off</dt>
            <dd>{data.timeOff.length}</dd>
          </div>
          <div>
            <dt>Holidays</dt>
            <dd>{data.holidays.length}</dd>
          </div>
          <div>
            <dt>Pins</dt>
            <dd>{data.overrides.length}</dd>
          </div>
        </dl>
      </Panel>

      <Panel title="Sample data" subtitle="Fictional, and safe to replace.">
        <p className="small">
          The seed is 33 people across 5 pods and 12 brands, built to exercise every assessment
          case: single-resource brands, a shared process with weekday floors, a mid-month joiner, a
          dated brand-calendar change and a leave that crosses the month boundary. Changes are saved
          in this browser only. Reset restores the fictional dataset and discards pins, time off,
          publications and configuration edits.
        </p>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--sm btn--danger"
            onClick={() => {
              if (window.confirm('Reset to the sample dataset? Local edits will be lost.')) {
                reset();
                setMessage('Sample dataset restored.');
              }
            }}
          >
            Reset to sample data
          </button>
        </div>
        <p className="panel__footnote">
          Pins: {data.overrides.length}. Clearing them re-runs the rules engine without touching
          people, brands or leave.
        </p>
      </Panel>
    </div>
  );
}
