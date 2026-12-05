import { useMemo, useState } from 'react';
import type { AppData, Roster } from '../types';
import { RULE_LABEL, STATE_LABEL } from '../types';
import { monthDates, ruleFor } from '../engine/calendar';
import { RosterGrid, Legend, type GridRow, type GridSelection } from '../components/RosterGrid';
import { CellInspector } from '../components/CellInspector';
import { ChangeSimulator } from '../components/ChangeSimulator';
import { Panel } from '../components/ui';
import { cx } from '../lib/utils';

type Level = 'company' | 'pod' | 'brand' | 'process' | 'employee';

const LEVELS: Array<{ key: Level; label: string }> = [
  { key: 'company', label: 'Company' },
  { key: 'pod', label: 'Pod' },
  { key: 'brand', label: 'Brand' },
  { key: 'process', label: 'Process' },
  { key: 'employee', label: 'Person' },
];

export function RosterView({
  data,
  roster,
  month,
}: {
  data: AppData;
  roster: Roster;
  month: string;
}) {
  const dates = useMemo(() => monthDates(month), [month]);
  const [level, setLevel] = useState<Level>('company');
  const [podId, setPodId] = useState(data.pods[0]?.id ?? '');
  const [brandId, setBrandId] = useState(data.brands[0]?.id ?? '');
  const [processId, setProcessId] = useState(data.processes[0]?.id ?? '');
  const [employeeId, setEmployeeId] = useState(data.employees[0]?.id ?? '');
  const [selection, setSelection] = useState<GridSelection | null>(null);

  const podById = useMemo(() => new Map(data.pods.map((p) => [p.id, p])), [data.pods]);
  const brandById = useMemo(() => new Map(data.brands.map((b) => [b.id, b])), [data.brands]);
  const processById = useMemo(
    () => new Map(data.processes.map((p) => [p.id, p])),
    [data.processes],
  );

  const primaryBrandName = (id: string): string => {
    const primary = data.assignments.find((a) => a.employee_id === id && a.is_primary_owner);
    const any = primary ?? data.assignments.find((a) => a.employee_id === id);
    if (!any) return 'Unassigned';
    return brandById.get(any.brand_id)?.name ?? 'Unassigned';
  };

  const rows: GridRow[] = useMemo(() => {
    if (level === 'company') {
      return data.pods.flatMap((pod) =>
        data.employees
          .filter((e) => e.pod_id === pod.id)
          .map((employee) => ({
            id: employee.id,
            kind: 'employee' as const,
            title: employee.name,
            meta: employee.role,
            group: pod.name,
            employeeId: employee.id,
          })),
      );
    }
    if (level === 'pod') {
      const pod = podById.get(podId);
      return data.employees
        .filter((e) => e.pod_id === podId)
        .map((employee) => ({
          id: employee.id,
          kind: 'employee' as const,
          title: employee.name,
          meta: employee.role,
          group: pod?.name ?? 'Pod',
          employeeId: employee.id,
        }));
    }
    if (level === 'brand') {
      const brand = brandById.get(brandId);
      return data.processes
        .filter((p) => p.brand_id === brandId)
        .map((process) => ({
          id: process.id,
          kind: 'process' as const,
          title: process.name,
          meta: brand
            ? `${RULE_LABEL[ruleFor(brand, process)]} · floor ${process.min_headcount_default}`
            : '',
          group: brand?.name ?? 'Brand',
          processId: process.id,
          brandId,
        }));
    }
    if (level === 'process') {
      const process = processById.get(processId);
      const brand = process ? brandById.get(process.brand_id) : undefined;
      const ordered = data.assignments
        .filter((a) => a.process_id === processId)
        .sort((a, b) => Number(b.is_primary_owner) - Number(a.is_primary_owner));
      return ordered.map((assignment) => {
        const employee = data.employees.find((e) => e.id === assignment.employee_id);
        return {
          id: assignment.id,
          kind: 'employee' as const,
          title: employee?.name ?? assignment.employee_id,
          meta: `${assignment.is_primary_owner ? 'Primary owner' : 'Backup'}${
            employee ? ` · ${employee.role}` : ''
          }`,
          group: `${brand?.name ?? 'Brand'} · ${process?.name ?? 'Process'}`,
          employeeId: assignment.employee_id,
          brandId: brand?.id,
          processId,
        };
      });
    }
    const employee = data.employees.find((e) => e.id === employeeId);
    return employee
      ? [
          {
            id: employee.id,
            kind: 'employee' as const,
            title: employee.name,
            meta: employee.role,
            group: podById.get(employee.pod_id)?.name ?? 'Person',
            employeeId: employee.id,
          },
        ]
      : [];
  }, [level, data, podById, brandById, processById, podId, brandId, processId, employeeId]);

  const focus = useMemo(() => {
    if (level === 'brand') {
      const brand = brandById.get(brandId);
      const cells = roster.coverage.filter((c) => c.brand_id === brandId && c.operating);
      const required = cells.reduce((s, c) => s + c.required, 0);
      const filled = cells.reduce((s, c) => s + Math.min(c.assigned, c.required), 0);
      return `${brand?.name ?? 'Brand'} · ${cells.length} open process-days · ${filled}/${required} covered`;
    }
    if (level === 'process') {
      const process = processById.get(processId);
      const brand = process ? brandById.get(process.brand_id) : undefined;
      const cells = roster.coverage.filter((c) => c.process_id === processId);
      const operating = cells.filter((c) => c.operating);
      const gaps = operating.filter((c) => c.assigned < c.required).length;
      return `${brand?.name ?? ''} · ${process?.name ?? ''} · ${
        operating.length
      } operating days · ${gaps} uncovered`;
    }
    if (level === 'employee') {
      const person = data.employees.find((e) => e.id === employeeId);
      const mine = roster.entries.filter((e) => e.employee_id === employeeId);
      const counts = mine.reduce<Record<string, number>>((acc, entry) => {
        acc[entry.state] = (acc[entry.state] ?? 0) + 1;
        return acc;
      }, {});
      return `${person?.name ?? ''} · ${Object.entries(counts)
        .map(([state, count]) => `${count} ${STATE_LABEL[state as keyof typeof STATE_LABEL].toLowerCase()}`)
        .join(' · ')}`;
    }
    if (level === 'pod') {
      const pod = podById.get(podId);
      return `${pod?.name ?? 'Pod'} · ${
        data.employees.filter((e) => e.pod_id === podId).length
      } people · ${data.brands.filter((b) => b.pod_id === podId).length} brands`;
    }
    return `${data.employees.length} people · ${data.brands.length} brands · ${data.processes.length} processes`;
  }, [level, brandId, processId, employeeId, podId, data, roster, brandById, processById, podById]);

  return (
    <div className="roster-view">
      <section className="view-toolbar">
        <div className="seg" role="group" aria-label="Roster level">
          {LEVELS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={cx('seg__btn', level === option.key && 'is-active')}
              onClick={() => {
                setLevel(option.key);
                setSelection(null);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="toolbar-filters">
          {(level === 'pod' || level === 'employee') && (
            <label className="inline-field">
              <span>Pod</span>
              <select
                className="input input--sm"
                value={level === 'employee' ? data.employees.find((e) => e.id === employeeId)?.pod_id ?? podId : podId}
                onChange={(event) => {
                  setPodId(event.target.value);
                  if (level === 'employee') {
                    const first = data.employees.find((e) => e.pod_id === event.target.value);
                    if (first) setEmployeeId(first.id);
                  }
                  setSelection(null);
                }}
              >
                {data.pods.map((pod) => (
                  <option key={pod.id} value={pod.id}>
                    {pod.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(level === 'brand' || level === 'process') && (
            <label className="inline-field">
              <span>Brand</span>
              <select
                className="input input--sm"
                value={
                  level === 'process'
                    ? processById.get(processId)?.brand_id ?? brandId
                    : brandId
                }
                onChange={(event) => {
                  setBrandId(event.target.value);
                  if (level === 'process') {
                    const first = data.processes.find((p) => p.brand_id === event.target.value);
                    if (first) setProcessId(first.id);
                  }
                  setSelection(null);
                }}
              >
                {data.brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {level === 'process' && (
            <label className="inline-field">
              <span>Process</span>
              <select
                className="input input--sm"
                value={processId}
                onChange={(event) => {
                  setProcessId(event.target.value);
                  setSelection(null);
                }}
              >
                {data.processes
                  .filter((p) => p.brand_id === (processById.get(processId)?.brand_id ?? brandId))
                  .map((process) => (
                    <option key={process.id} value={process.id}>
                      {process.name}
                    </option>
                  ))}
              </select>
            </label>
          )}

          {level === 'employee' && (
            <label className="inline-field">
              <span>Person</span>
              <select
                className="input input--sm"
                value={employeeId}
                onChange={(event) => {
                  setEmployeeId(event.target.value);
                  setSelection(null);
                }}
              >
                {data.employees
                  .filter(
                    (e) => e.pod_id === (data.employees.find((x) => x.id === employeeId)?.pod_id ?? podId),
                  )
                  .map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
      </section>

      <p className="view-focus">{focus}</p>

      <div className={cx('roster-layout', selection && 'has-inspector')}>
        <div className="roster-grid-wrap">
          <RosterGrid
            data={data}
            roster={roster}
            dates={dates}
            rows={rows}
            selection={selection}
            onSelect={setSelection}
          />
          <Legend />
        </div>
        {selection && (
          <CellInspector
            data={data}
            roster={roster}
            selection={selection}
            onClose={() => setSelection(null)}
          />
        )}
      </div>

      <div className="two-col two-col--wide">
        <ChangeSimulator data={data} roster={roster} month={month} />
        <Panel
          title="Reading the grid"
          subtitle="What each mark means, and where the line between hard and soft sits."
        >
          <ul className="rule-list">
            <li>
              A <strong>brand code</strong> in a cell (MAR, WLD, IBX…) means the person is working
              that day for that brand and covering every process they are trained on there.
            </li>
            <li>
              <strong>Weekly off</strong> is a hard rule. If it lands on an operating day with no
              backup, the roster flags it rather than quietly cancelling the off.
            </li>
            <li>
              <strong>PL</strong>, <strong>CO</strong> and <strong>UA</strong> are approved time off
              and always win. <strong>MO</strong> is a manager-off pin from the inspector.
            </li>
            <li>
              <strong>·</strong> is available but unassigned. That capacity is what the conflict
              centre uses for suggested cover.
            </li>
            <li>
              Click any cell to open day detail. Pins survive regeneration; clearing the month's pins
              returns to the pure rules engine.
            </li>
          </ul>
          <p className="panel__footnote">
            PrimaryBrand fallback: {primaryBrandName(employeeId)}.
          </p>
        </Panel>
      </div>
    </div>
  );
}
