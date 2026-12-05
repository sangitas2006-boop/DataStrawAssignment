import { useMemo, useState } from 'react';
import { NAV_ITEMS, type ViewKey } from './nav';
import { useStore } from './store/store';
import { generateRoster } from './engine/scheduler';
import { currentMonth, monthLabel, shiftMonth } from './engine/calendar';
import { coverageCsv, conflictsCsv, rosterCsv } from './lib/csv';
import { downloadText } from './lib/utils';
import { Overview } from './views/Overview';
import { RosterView } from './views/Roster';
import { CoverageView } from './views/Coverage';
import { ConflictsView } from './views/Conflicts';
import { PeopleView } from './views/People';
import { ConfigureView } from './views/Configure';
import { Assumptions } from './views/Assumptions';
import { ChangesView } from './views/Changes';
import { KpiStrip } from './components/KpiStrip';
import { PublishBar } from './components/PublishBar';
import { cx } from './lib/utils';

export default function App() {
  const { data, lastSaved } = useStore();
  const [view, setView] = useState<ViewKey>('overview');
  const [month, setMonth] = useState(currentMonth());
  const [showAssumptions, setShowAssumptions] = useState(false);

  const roster = useMemo(() => generateRoster(data, month), [data, month]);
  const active = NAV_ITEMS.find((item) => item.key === view) ?? NAV_ITEMS[0];

  const exportRoster = () =>
    downloadText(`rota-desk-${month}-roster.csv`, rosterCsv(data, roster), 'text/csv;charset=utf-8');
  const exportCoverage = () =>
    downloadText(
      `rota-desk-${month}-coverage.csv`,
      coverageCsv(data, roster.coverage),
      'text/csv;charset=utf-8',
    );
  const exportConflicts = () =>
    downloadText(
      `rota-desk-${month}-flags.csv`,
      conflictsCsv(data, roster.conflicts),
      'text/csv;charset=utf-8',
    );

  return (
    <div className="app">
      <aside className="rail">
        <div className="rail__brand">
          <span className="rail__mark">Rota</span>
          <span className="rail__mark rail__mark--accent">Desk</span>
        </div>
        <p className="rail__tagline">Roster control for multi-brand operations</p>

        <nav className="rail__nav" aria-label="Sections">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={cx('rail__link', view === item.key && 'is-active')}
              onClick={() => setView(item.key)}
            >
              <span>{item.label}</span>
              {item.key === 'conflicts' &&
                roster.stats.blocker_count + roster.stats.critical_count > 0 && (
                  <span className="rail__badge">
                    {roster.stats.blocker_count + roster.stats.critical_count}
                  </span>
                )}
            </button>
          ))}
        </nav>

        <div className="rail__foot">
          <button
            type="button"
            className="rail__assumption"
            onClick={() => setShowAssumptions(true)}
          >
            Assumptions &amp; rules
          </button>
          <p className="rail__meta">
            {roster.stats.active_employee_count} people · {roster.stats.brand_count} brands
            <br />
            {roster.stats.blocker_count} blocking · {roster.stats.warning_count} warnings
          </p>
          <p className="rail__stamp">
            Local workspace · v2
            <br />
            {lastSaved
              ? `Saved ${new Date(lastSaved).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : 'Saved in this browser'}
          </p>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar__lead">
            <p className="eyebrow">{active.hint}</p>
            <h1>{active.label}</h1>
          </div>

          <div className="month-switch">
            <button
              type="button"
              className="month-switch__arrow"
              aria-label="Previous month"
              onClick={() => setMonth((current) => shiftMonth(current, -1))}
            >
              ←
            </button>
            <div className="month-switch__center">
              <input
                type="month"
                className="month-input"
                value={month}
                min="2024-01"
                max="2030-12"
                onChange={(event) => event.target.value && setMonth(event.target.value)}
              />
              <span className="month-switch__label">{monthLabel(month)}</span>
            </div>
            <button
              type="button"
              className="month-switch__arrow"
              aria-label="Next month"
              onClick={() => setMonth((current) => shiftMonth(current, 1))}
            >
              →
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setMonth(currentMonth())}
            >
              Today
            </button>
          </div>

          <div className="topbar__actions">
            <button type="button" className="btn btn--sm" onClick={exportRoster}>
              Roster CSV
            </button>
            <button type="button" className="btn btn--sm" onClick={exportCoverage}>
              Coverage CSV
            </button>
            <button type="button" className="btn btn--sm" onClick={exportConflicts}>
              Flags CSV
            </button>
          </div>
        </header>

        <KpiStrip roster={roster} month={month} />
        <PublishBar data={data} roster={roster} month={month} onNavigate={setView} />

        <div className="view">
          {view === 'overview' && (
            <Overview data={data} roster={roster} month={month} onNavigate={setView} />
          )}
          {view === 'roster' && <RosterView data={data} roster={roster} month={month} />}
          {view === 'coverage' && <CoverageView data={data} roster={roster} month={month} />}
          {view === 'conflicts' && <ConflictsView data={data} roster={roster} />}
          {view === 'changes' && <ChangesView data={data} roster={roster} month={month} />}
          {view === 'people' && <PeopleView data={data} roster={roster} month={month} />}
          {view === 'configure' && <ConfigureView data={data} month={month} />}
        </div>
      </main>

      {showAssumptions && <Assumptions onClose={() => setShowAssumptions(false)} />}
    </div>
  );
}
