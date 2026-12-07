import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { NAV_GROUPS, NAV_ITEMS, type ViewKey } from './nav';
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
import { Home } from './views/Home';
import { KpiStrip } from './components/KpiStrip';
import { PublishBar } from './components/PublishBar';
import { Icon } from './components/Icon';
import { LogoMark } from './components/Logo';
import { cx } from './lib/utils';

export default function App() {
  const { data, lastSaved } = useStore();
  const [view, setView] = useState<ViewKey>('overview');
  const [month, setMonth] = useState(currentMonth());
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#\/?/, ''));

  useEffect(() => {
    const onHashChange = () => setRoute(window.location.hash.replace(/^#\/?/, ''));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const go = (next: string) => {
    window.location.hash = next ? `/${next}` : '/';
    setRoute(next);
    window.scrollTo(0, 0);
  };

  const roster = useMemo(() => generateRoster(data, month), [data, month]);
  const active = NAV_ITEMS.find((item) => item.key === view) ?? NAV_ITEMS[0];
  const blockers = roster.stats.blocker_count + roster.stats.critical_count;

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

  const switchView = (next: ViewKey) => {
    setView(next);
    window.scrollTo(0, 0);
  };

  const closeMenu = (event: MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.closest('details')?.removeAttribute('open');
  };

  if (route !== 'workspace') {
    return <Home data={data} roster={roster} month={month} onEnter={() => go('workspace')} />;
  }

  return (
    <div className="app">
      <aside className="rail">
        <div className="rail__head">
          <button
            type="button"
            className="rail__brand"
            onClick={() => go('')}
            aria-label="Rota Desk home"
          >
            <LogoMark size={26} tone="cream" />
            <span className="rail__wordmark">
              Rota <em>Desk</em>
            </span>
          </button>

          <button
            type="button"
            className="workspace"
            onClick={() => setView('configure')}
            aria-label="Meridian Group workspace"
          >
            <span className="workspace__logo" aria-hidden>
              MG
            </span>
            <span className="workspace__text">
              <strong>Meridian Group</strong>
              <span>
                {roster.stats.active_employee_count} people · {roster.stats.brand_count} brands
              </span>
            </span>
            <Icon name="chevron" className="workspace__chev" />
          </button>
        </div>

        <nav className="rail__nav" aria-label="Sections">
          {NAV_GROUPS.map((group) => (
            <div className="rail__group" key={group.name}>
              <p className="rail__group-label">{group.name}</p>
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={cx('rail__link', view === item.key && 'is-active')}
                  aria-current={view === item.key ? 'page' : undefined}
                  onClick={() => switchView(item.key)}
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                  {item.key === 'conflicts' && blockers > 0 && (
                    <span className="rail__badge">{blockers}</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="rail__foot">
          <button type="button" className="rail__help" onClick={() => setShowAssumptions(true)}>
            <Icon name="help" />
            <span>How this plan works</span>
          </button>

          <div className="user-card">
            <span className="user-card__avatar" aria-hidden>
              PR
            </span>
            <span className="user-card__text">
              <strong>Priya Raman</strong>
              <span>Operations lead</span>
            </span>
          </div>

          <p className="rail__stamp">
            {lastSaved
              ? `Autosaved · ${new Date(lastSaved).toLocaleTimeString(undefined, {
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
            <p className="topbar__crumb">
              {active.group}
              <span>/</span>
              {monthLabel(month)}
            </p>
            <h1>{active.label}</h1>
            <p className="topbar__hint">{active.hint}</p>
          </div>

          <div className="topbar__right">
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

            <details className="menu">
              <summary className="btn btn--sm">
                Export
                <Icon name="chevron" />
              </summary>
              <div className="menu__list">
                <button
                  type="button"
                  className="menu__item"
                  onClick={(event) => {
                    exportRoster();
                    closeMenu(event);
                  }}
                >
                  Roster CSV
                </button>
                <button
                  type="button"
                  className="menu__item"
                  onClick={(event) => {
                    exportCoverage();
                    closeMenu(event);
                  }}
                >
                  Coverage CSV
                </button>
                <button
                  type="button"
                  className="menu__item"
                  onClick={(event) => {
                    exportConflicts();
                    closeMenu(event);
                  }}
                >
                  Flags CSV
                </button>
              </div>
            </details>
          </div>
        </header>

        <KpiStrip roster={roster} month={month} />
        <PublishBar data={data} roster={roster} month={month} onNavigate={switchView} />

        <div className="view">
          {view === 'overview' && (
            <Overview data={data} roster={roster} month={month} onNavigate={switchView} />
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
