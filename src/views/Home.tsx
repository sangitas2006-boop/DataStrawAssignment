import type { AppData, Roster } from '../types';
import { monthLabel } from '../engine/calendar';
import { LogoMark } from '../components/Logo';
import '../home.css';

const WEEK = [
  ['WORKING', 'WORKING', 'WORKING', 'LEAVE', 'WORKING', 'WEEKLY_OFF', 'WEEKLY_OFF'],
  ['WORKING', 'WORKING', 'WEEKLY_OFF', 'WORKING', 'WORKING', 'WORKING', 'WEEKLY_OFF'],
  ['WORKING', 'WEEKLY_OFF', 'WORKING', 'WORKING', 'WORKING', 'WORKING', 'WEEKLY_OFF'],
];

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function Home({
  data,
  roster,
  month,
  onEnter,
}: {
  data: AppData;
  roster: Roster;
  month: string;
  onEnter: () => void;
}) {
  const stats = roster.stats;
  const brands = data.brands.slice(0, 12);

  return (
    <div className="mkt">
      <header className="mkt-nav">
        <div className="mkt-nav__inner">
          <button type="button" className="mkt-brand" onClick={() => scrollTo('top')}>
            <LogoMark size={32} />
            <span className="mkt-brand__word">
              Rota <em>Desk</em>
            </span>
          </button>

          <nav className="mkt-nav__links" aria-label="Homepage sections">
            <button type="button" onClick={() => scrollTo('platform')}>
              Platform
            </button>
            <button type="button" onClick={() => scrollTo('numbers')}>
              Why it works
            </button>
            <button type="button" onClick={() => scrollTo('how')}>
              How it works
            </button>
          </nav>

          <div className="mkt-nav__actions">
            <button type="button" className="mkt-link" onClick={onEnter}>
              Sign in
            </button>
            <button type="button" className="mkt-btn mkt-btn--dark" onClick={onEnter}>
              <span className="mkt-btn__long">Open the workspace</span>
              <span className="mkt-btn__short">Open app</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="mkt-hero">
          <div className="mkt-hero__card">
            <img
              className="mkt-hero__img"
              src="/hero-hills.jpg"
              alt="Sunlit green hills folding into blue ridges"
            />
            <div className="mkt-hero__wash" aria-hidden />
            <div className="mkt-hero__content">
              <span className="mkt-pill">Rota planning for multi-brand operations</span>
              <h1>
                The monthly roster that <em>checks itself</em> before you publish.
              </h1>
              <p className="mkt-hero__sub">
                Turn {stats.active_employee_count} people, {stats.brand_count} brand calendars and a
                pile of leave requests into one plan that names every gap, every conflict — and
                who can cover it.
              </p>
              <div className="mkt-hero__cta">
                <button type="button" className="mkt-btn mkt-btn--dark" onClick={onEnter}>
                  Open the live demo
                </button>
                <button
                  type="button"
                  className="mkt-btn mkt-btn--glass"
                  onClick={() => scrollTo('numbers')}
                >
                  See what it catches
                </button>
              </div>
            </div>
          </div>

          <div className="mkt-stats" role="list" aria-label="Demo workspace at a glance">
            <div className="mkt-stat" role="listitem">
              <span className="mkt-stat__value">{stats.coverage_rate.toFixed(1)}%</span>
              <span className="mkt-stat__label">coverage against published floors</span>
            </div>
            <div className="mkt-stat" role="listitem">
              <span className="mkt-stat__value">{stats.operating_slots}</span>
              <span className="mkt-stat__label">staffing slots checked, every month</span>
            </div>
            <div className="mkt-stat" role="listitem">
              <span className="mkt-stat__value">{stats.brand_count}</span>
              <span className="mkt-stat__label">brand calendars running in parallel</span>
            </div>
            <div className="mkt-stat" role="listitem">
              <span className="mkt-stat__value">{stats.uncovered_process_days}</span>
              <span className="mkt-stat__label">uncovered process-days caught in {monthLabel(month)}</span>
            </div>
            <div className="mkt-stats__foot">
              <span className="mkt-stats__note">
                Modelled on a {stats.active_employee_count}-person, {stats.brand_count}-brand
                operation:
              </span>
              <ul className="mkt-brands">
                {brands.map((brand) => (
                  <li key={brand.id}>{brand.name}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mkt-section" id="platform">
          <div className="mkt-section__head">
            <span className="mkt-eyebrow">The platform</span>
            <h2>Built for the part a spreadsheet can’t hold</h2>
            <p>
              {stats.brand_count} brands, {data.pods.length} pods, part-time people and three
              kinds of calendar. Rota Desk holds the rules once, then re-checks every day of the
              month each time anything moves.
            </p>
          </div>

          <div className="mkt-cards">
            <article className="mkt-card">
              <div className="mkt-mock mkt-mock--roster" aria-hidden>
                <div className="mkt-mock__head">
                  <span>Pod · Lantern</span>
                  <span>Dec</span>
                </div>
                <div className="mkt-mock__grid">
                  {WEEK.map((row, rowIndex) => (
                    <div className="mkt-mock__row" key={rowIndex}>
                      <span className="mkt-mock__name">
                        {['Devika Rao', 'Pranav Reddy', 'Zoya Sheikh'][rowIndex]}
                      </span>
                      {row.map((state, cellIndex) => (
                        <span
                          key={cellIndex}
                          className={`mkt-mock__cell is-${state.toLowerCase()}`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <h3>Coverage floors, per process</h3>
              <p>
                Set a minimum for each process, weekday and date — not one number for the whole
                company. Every brand keeps its own calendar, including holidays that only apply to
                one of them.
              </p>
            </article>

            <article className="mkt-card">
              <div className="mkt-mock mkt-mock--conflict" aria-hidden>
                <div className="mkt-mock__badges">
                  <span className="mkt-badge">Blocker</span>
                  <span className="mkt-mock__date">Tue 14 Dec</span>
                </div>
                <strong>Wildroot · Customer Service — 0 of 1 covered</strong>
                <p>Cover option: Vivek Raman — relief pool, free today.</p>
                <span className="mkt-mock__link">3 more candidates ranked →</span>
              </div>
              <h3>Conflicts that explain themselves</h3>
              <p>
                No codes without context. Each flag says what broke, why it broke, and who is free,
                trained and safe to move — ranked by how little disruption the change causes.
              </p>
            </article>

            <article className="mkt-card">
              <div className="mkt-mock mkt-mock--publish" aria-hidden>
                <div className="mkt-mock__bar">
                  <span className="mkt-mock__dot" />
                  <span className="mkt-mock__state">Draft</span>
                  <span className="mkt-mock__meta">3 blocking gaps before sign-off</span>
                </div>
                <div className="mkt-mock__bar is-published">
                  <span className="mkt-mock__dot" />
                  <span className="mkt-mock__state">Published</span>
                  <span className="mkt-mock__meta">3 changes since sign-off</span>
                </div>
              </div>
              <h3>Publishing freezes the plan</h3>
              <p>
                Sign-off stores a snapshot. Edits after that are reported as a diff instead of
                silently rewriting what the team was told.
              </p>
            </article>
          </div>
        </section>

        <section className="mkt-section mkt-section--split" id="numbers">
          <div className="mkt-compare">
            <div className="mkt-compare__col">
              <span className="mkt-eyebrow">The spreadsheet</span>
              <h3>Coverage checked by eye</h3>
              <ul>
                <li>One number per day, whatever the process needs.</li>
                <li>Leave hides in three inboxes and a WhatsApp thread.</li>
                <li>Gaps surface on the morning they happen.</li>
                <li>Republishing quietly overwrites what people were told.</li>
              </ul>
            </div>
            <div className="mkt-compare__col mkt-compare__col--after">
              <span className="mkt-eyebrow">With Rota Desk</span>
              <h3>The rules run every time</h3>
              <ul>
                <li>
                  {stats.process_count} processes with their own floors, {stats.brand_count} brand
                  calendars.
                </li>
                <li>Leave, comp offs and unavailability are hard constraints.</li>
                <li>
                  {stats.operating_slots} slots validated per month, {stats.uncovered_process_days}{' '}
                  gaps found in {monthLabel(month)}.
                </li>
                <li>Published plans stay frozen; later edits become a change log.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="mkt-section" id="how">
          <div className="mkt-section__head">
            <span className="mkt-eyebrow">How it works</span>
            <h2>Three steps, once a month</h2>
          </div>
          <ol className="mkt-steps">
            <li>
              <span className="mkt-steps__num">01</span>
              <h3>Describe the operation</h3>
              <p>
                Brands, processes, pods, people, weekly offs and time off. Import a CSV or type it
                in — it saves as you go.
              </p>
            </li>
            <li>
              <span className="mkt-steps__num">02</span>
              <h3>Generate and inspect</h3>
              <p>
                The engine assigns every operating day, then re-validates. Open a cell to see who
                works it and why, or to pin a different person.
              </p>
            </li>
            <li>
              <span className="mkt-steps__num">03</span>
              <h3>Resolve, publish, track</h3>
              <p>
                Work the flags in severity order, sign the month off, and see exactly what changed
                after the team was told.
              </p>
            </li>
          </ol>
        </section>

        <section className="mkt-cta">
          <img className="mkt-cta__img" src="/hero-hills.jpg" alt="" aria-hidden />
          <div className="mkt-cta__wash" aria-hidden />
          <div className="mkt-cta__content">
            <h2>Meet your next monthly roster</h2>
            <p>
              No sign-up, no sample screenshots. The demo workspace is the product, running on a
              seeded {stats.active_employee_count}-person operation.
            </p>
            <button type="button" className="mkt-btn mkt-btn--dark" onClick={onEnter}>
              Open the workspace
            </button>
          </div>
        </section>
      </main>

      <footer className="mkt-foot">
        <div className="mkt-foot__inner">
          <span className="mkt-foot__brand">
            <LogoMark size={22} />
            <span className="mkt-brand__word">
              Rota <em>Desk</em>
            </span>
          </span>
          <span className="mkt-foot__note">
            Monthly rosters for multi-brand teams · demo data, {stats.brand_count} brands ·{' '}
            {monthLabel(month)}
          </span>
          <button type="button" className="mkt-link" onClick={onEnter}>
            Open the workspace
          </button>
        </div>
      </footer>
    </div>
  );
}
