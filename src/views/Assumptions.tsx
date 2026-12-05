export function Assumptions({ onClose }: { onClose: () => void }) {
  return (
    <div className="drawer-wrap" role="dialog" aria-modal="true" aria-label="Assumptions and rules">
      <button type="button" className="drawer-scrim" aria-label="Close" onClick={onClose} />
      <aside className="drawer">
        <header className="drawer__head">
          <div>
            <p className="eyebrow">Operating rules</p>
            <h2 className="drawer__title">Assumptions &amp; rules</h2>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="drawer__body">
          <section>
            <h3>1. Hard constraints, in order</h3>
            <ol className="rule-list rule-list--numbered">
              <li>
                <strong>Approved time off wins.</strong> Planned leave, comp off and “unavailable”
                all remove the person from allocation for the affected dates.
              </li>
              <li>
                <strong>The brand calendar decides whether a process opens.</strong> A process may
                override its brand — Wildroot NDR runs Mon–Sat while Wildroot CS runs 365 days.
              </li>
              <li>
                <strong>Default weekly offs are not overridden.</strong> If a weekly off lands on an
                operating day with no cover, that is a critical flag, not a silent fix.
              </li>
              <li>
                <strong>One brand per person per day.</strong> Within that brand they cover every
                process they are trained on, so a single-resource owner can carry CS and ACC on the
                same day.
              </li>
              <li>
                <strong>No double booking.</strong> The scheduler allocates a person once; the
                validator re-checks the invariant and reports duplicates.
              </li>
            </ol>
          </section>

          <section>
            <h3>2. Soft constraints</h3>
            <p>
              Preferred off days, even weekly-off spread and avoiding cross-brand juggling are
              best-effort. Coverage outranks them every time. When a preference cannot be met the
              roster raises an info flag naming the person and the first affected date, instead of
              pretending the preference was honoured.
            </p>
          </section>

          <section>
            <h3>3. Time-off semantics</h3>
            <ul className="rule-list">
              <li>
                <strong>Planned leave</strong> and <strong>comp off</strong> are both full-day
                blocks. There are no half days in this model.
              </li>
              <li>
                <strong>Unavailable</strong> is for a single day or short window and is treated
                exactly like leave for coverage purposes.
              </li>
              <li>
                <strong>Pending requests are not enforced.</strong> They are surfaced as a warning
                when they overlap a rostered day, so the approver can see the damage before
                approving.
              </li>
            </ul>
          </section>

          <section>
            <h3>4. Coverage floors</h3>
            <p>
              Every process has a default minimum headcount. A weekday key (MON…SUN) or a specific
              date (2026-12-31) can raise or lower that floor. Resolution order:{' '}
              <span className="mono">date override → weekday override → process default</span>.
              Holidays close the process unless its calendar is 365 days.
            </p>
          </section>

          <section>
            <h3>5. Tie-breaking</h3>
            <ol className="rule-list rule-list--numbered">
              <li>Brands with the least slack (eligible people minus required) are solved first.</li>
              <li>A primary owner is preferred over a backup for the same process.</li>
              <li>
                Between two eligible people, the one who covers more of the brand's unmet processes
                is chosen, which keeps single-resource brands intact.
              </li>
              <li>
                A cross-brand move only happens if the releasing brand stays above every floor; the
                move leaves a written note on the day.
              </li>
            </ol>
          </section>

          <section>
            <h3>6. Manual edits, regeneration and publishing</h3>
            <p>
              A manager decision is stored as a pin for one person on one date: force-off, or assign
              to a brand/process. The roster is always re-solved from data plus pins, so edits
              survive imports, rule changes and month switches. “Regenerate” clears the month's pins
              and returns to the pure rules result.
            </p>
            <p>
              Publishing freezes a copy of the solved month. It does not change rules or pins: it
              creates a third layer, so later edits appear as a Before → After change log rather
              than silently rewriting the plan the pod was sent. Republishing replaces the snapshot.
            </p>
          </section>

          <section>
            <h3>7. Severity and metadata</h3>
            <ul className="rule-list">
              <li>
                <strong>Blocker</strong> — a hard rule is broken: an operating process is below its
                floor, has no assigned staff, or a person is double booked.
              </li>
              <li>
                <strong>Critical</strong> — someone is rostered against an approved absence. The
                engine cannot produce this, so it indicates data changed underneath it.
              </li>
              <li>
                <strong>Warning</strong> — coverage holds but the plan is fragile, tiring or visibly
                unfair: a single trained person, a 7+ day run, an uneven weekly-off spread, a pending
                request, a cross-brand move.
              </li>
              <li>
                <strong>Info</strong> — backup cover, a preference miss, a mid-month calendar change,
                an absence crossing the month boundary.
              </li>
            </ul>
            <p>
              Every flag also carries structured scope (date, pod, brand, process, employee), a root
              cause sentence, an impact sentence and, where relevant, an impact chain naming the
              other brands or people affected.
            </p>
          </section>

          <section>
            <h3>8. Edge cases the model handles explicitly</h3>
            <ul className="rule-list">
              <li>
                <strong>Mid-month joiners and leavers.</strong> Employment dates are optional per
                person; outside the window the day reads NS or OF and is never allocated.
              </li>
              <li>
                <strong>Mid-month rule changes.</strong> A brand can store dated operating-rule
                changes. The calendar resolves day by day, so the first half of the month is not
                re-written by the second half.
              </li>
              <li>
                <strong>Leaves spanning months.</strong> Time-off windows are absolute dates. The
                roster applies the visible days and raises an info flag that the absence continues
                into the adjacent month, so boundary days are never a mystery.
              </li>
              <li>
                <strong>Month length.</strong> Dates come from the calendar, so 28/29/30/31-day
                months and leap years need no special case.
              </li>
              <li>
                <strong>Mid-month floor changes.</strong> A process floor can be set per date, which
                covers launches and peak days without a second roster.
              </li>
              <li>
                <strong>Zero-headcount days.</strong> A floor of 0 closes the process and removes its
                slots from the coverage denominator.
              </li>
            </ul>
          </section>

          <section>
            <h3>9. Fatigue, fairness and what the solver promises</h3>
            <p>
              Allocation is greedy by scarcity with a constrained repair pass; the validator then
              checks the result. It guarantees no duplicate employee-days, no work during approved
              absence, no cross-brand move that leaves the releasing brand below a floor, and one
              brand per person per day. It does <em>not</em> guarantee an optimum: the fairness
              tie-break prefers shorter current runs and lighter months, but it never outranks
              coverage. Runs of 7+ days and a weekly-off spread above two days are reported as
              warnings rather than silently “fixed” by cancelling a weekly off.
            </p>
          </section>

          <section>
            <h3>10. Known limits</h3>
            <ul className="rule-list">
              <li>
                The solver is greedy with a repair pass, not an integer program. It is fast and
                explainable, but it can miss an exotic optimum. Every gap it leaves is reported with
                candidates rather than hidden.
              </li>
              <li>No shift times, hours or skills matrix: one working day is one slot.</li>
              <li>No WFH/partial-day states. A person is working or not.</li>
              <li>
                The change log compares against the published snapshot; it does not store user
                identities or a permanent audit history. That needs a server and accounts.
              </li>
              <li>
                This build stores the workspace in localStorage and ships with fictional sample
                data. JSON export/import is the hand-off path; the browser copy survives refreshes
                but not clearing site data.
              </li>
            </ul>
          </section>

          <section>
            <h3>11. Sample data</h3>
            <p>
              All names, brands and leave records are invented. The dataset is sized to exercise
              every assessment case: single-resource brands, split brands, a shared process with a
              higher weekday floor, cross-brand relief, three operating-calendar families, a
              brand-specific holiday, a pending request, a deliberate double-leave that produces
              three blocking gaps on Wildroot CS (14–16 Dec 2026), a joiner starting 15 Dec, a
              Kettle Black calendar extension from 20 Dec, and a leave request that runs from 30
              Dec into January.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
