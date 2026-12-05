import { useMemo, type ReactNode } from 'react';
import type { AppData, CoverageCell, Roster, RosterEntry } from '../types';
import { STATE_CODE, STATE_LABEL } from '../types';
import { dayNumber, longDate, resolveHoliday, shortDate, weekdayOf } from '../engine/calendar';
import { cx } from '../lib/utils';

export interface GridRow {
  id: string;
  kind: 'employee' | 'process';
  title: string;
  meta?: string;
  group?: string;
  employeeId?: string;
  processId?: string;
  brandId?: string;
}

export interface GridSelection {
  kind: 'employee' | 'process';
  date: string;
  employeeId?: string;
  processId?: string;
  brandId?: string;
}

/** Brand code while working; compact status code otherwise (WO, PH, L, CO…). */
function glyphFor(entry: RosterEntry, brandCode: string | undefined): string {
  return entry.state === 'WORKING' ? brandCode ?? STATE_CODE.WORKING : STATE_CODE[entry.state];
}

export function RosterGrid({
  data,
  roster,
  dates,
  rows,
  selection,
  onSelect,
}: {
  data: AppData;
  roster: Roster;
  dates: string[];
  rows: GridRow[];
  selection: GridSelection | null;
  onSelect: (selection: GridSelection) => void;
}) {
  const brandById = useMemo(() => new Map(data.brands.map((b) => [b.id, b])), [data.brands]);
  const processById = useMemo(
    () => new Map(data.processes.map((p) => [p.id, p])),
    [data.processes],
  );
  const entryAt = useMemo(() => {
    const map = new Map<string, RosterEntry>();
    for (const entry of roster.entries) map.set(`${entry.employee_id}|${entry.date}`, entry);
    return map;
  }, [roster.entries]);
  const coverageAt = useMemo(() => {
    const map = new Map<string, CoverageCell>();
    for (const cell of roster.coverage) map.set(`${cell.process_id}|${cell.date}`, cell);
    return map;
  }, [roster.coverage]);

  const groups = useMemo(() => {
    const map = new Map<string, GridRow[]>();
    for (const row of rows) {
      const key = row.group ?? '';
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [rows]);

  if (!rows.length) {
    return (
      <div className="matrix-empty">
        Nothing to show for this filter. Pick another pod, brand or process.
      </div>
    );
  }

  return (
    <div className="matrix-wrap">
      <table className="matrix">
        <thead>
          <tr>
            <th className="matrix__name">
              <span className="matrix__name-label">Person / process</span>
            </th>
            {dates.map((date) => {
              const isSunday = weekdayOf(date) === 'SUN';
              const holiday = resolveHoliday(data.holidays, date, '__global__');
              return (
                <th
                  key={date}
                  className={cx('matrix__day', isSunday && 'is-sunday', holiday && 'is-holiday')}
                  title={holiday ? `${longDate(date)} — ${holiday.name}` : longDate(date)}
                >
                  <span className="matrix__dow">{weekdayOf(date).slice(0, 1)}</span>
                  <span className="matrix__dom">{dayNumber(date)}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {groups.map(([group, groupRows]) => (
            <FragmentGroup key={group || 'ungrouped'} label={group} count={groupRows.length} columns={dates.length + 1}>
              {groupRows.map((row) => (
                <tr key={row.id} className={cx('matrix__row', `matrix__row--${row.kind}`)}>
                  <th className="matrix__name">
                    <span className="matrix__row-title">{row.title}</span>
                    {row.meta && <span className="matrix__row-meta">{row.meta}</span>}
                  </th>
                  {dates.map((date) => {
                    if (row.kind === 'employee' && row.employeeId) {
                      const entry = entryAt.get(`${row.employeeId}|${date}`);
                      if (!entry) {
                        return (
                          <td key={date} className="matrix__cell">
                            <span className="cell cell--empty">·</span>
                          </td>
                        );
                      }
                      const brand = entry.brand_id ? brandById.get(entry.brand_id) : null;
                      const glyph = glyphFor(entry, brand?.code);
                      const selected =
                        selection?.kind === 'employee' &&
                        selection.employeeId === row.employeeId &&
                        selection.date === date;
                      const tooltip =
                        entry.state === 'WORKING'
                          ? `${longDate(date)} · ${brand?.name} · ${entry.process_ids
                              .map((id) => processById.get(id)?.name ?? id)
                              .join(' / ')}`
                          : `${longDate(date)} · ${STATE_LABEL[entry.state]}`;
                      return (
                        <td key={date} className="matrix__cell">
                          <button
                            type="button"
                            title={tooltip}
                            onClick={() =>
                              onSelect({
                                kind: 'employee',
                                date,
                                employeeId: row.employeeId,
                                brandId: entry.brand_id ?? undefined,
                              })
                            }
                            className={cx(
                              'cell',
                              `cell--${entry.state.toLowerCase()}`,
                              entry.state === 'WORKING' && 'cell--brand',
                              selected && 'is-selected',
                            )}
                          >
                            {glyph}
                          </button>
                        </td>
                      );
                    }

                    const cell = row.processId
                      ? coverageAt.get(`${row.processId}|${date}`)
                      : undefined;
                    if (!cell) {
                      return (
                        <td key={date} className="matrix__cell">
                          <span className="cell cell--empty">·</span>
                        </td>
                      );
                    }
                    const selected =
                      selection?.kind === 'process' &&
                      selection.processId === row.processId &&
                      selection.date === date;
                    const status = !cell.operating
                      ? 'closed'
                      : cell.assigned >= cell.required
                        ? cell.assigned > cell.required
                          ? 'over'
                          : 'ok'
                        : cell.assigned === 0
                          ? 'gap'
                          : 'short';
                    return (
                      <td key={date} className="matrix__cell">
                        <button
                          type="button"
                          title={
                            cell.operating
                              ? `${longDate(date)} · ${cell.assigned} of ${cell.required} covered`
                              : `${longDate(date)} · closed (${cell.closed_reason ?? 'no floor'})`
                          }
                          onClick={() =>
                            onSelect({
                              kind: 'process',
                              date,
                              processId: row.processId,
                              brandId: row.brandId,
                            })
                          }
                          className={cx('cell cell--cover', `cell--${status}`, selected && 'is-selected')}
                        >
                          {cell.operating
                            ? cell.assigned === 0
                              ? 'GAP'
                              : `${cell.assigned}/${cell.required}`
                            : '·'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </FragmentGroup>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FragmentGroup({
  label,
  count,
  columns,
  children,
}: {
  label: string;
  count: number;
  columns: number;
  children: ReactNode;
}) {
  return (
    <>
      {label && (
        <tr className="matrix__group">
          <th colSpan={columns}>
            <span>{label}</span>
            <span className="matrix__group-count">{count}</span>
          </th>
        </tr>
      )}
      {children}
    </>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span className="legend__item">
        <i className="swatch swatch--working" /> MAR / W = working the brand
      </span>
      <span className="legend__item">WO weekly off</span>
      <span className="legend__item">PH public holiday</span>
      <span className="legend__item">L planned leave</span>
      <span className="legend__item">CO comp off</span>
      <span className="legend__item">UA unavailable</span>
      <span className="legend__item">MO manager off</span>
      <span className="legend__item">NS not started · OF left</span>
      <span className="legend__item">
        <i className="swatch swatch--ok" /> met
      </span>
      <span className="legend__item">
        <i className="swatch swatch--gap" /> GAP uncovered
      </span>
    </div>
  );
}

export function DayHeadLabel({ date }: { date: string }) {
  return <span>{shortDate(date)}</span>;
}
