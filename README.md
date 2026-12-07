# Rota Desk

**Constraint-driven monthly rostering for multi-brand support operations.**

Rota Desk turns brand calendars, process staffing floors, weekly offs, approved time off and
manager overrides into a month of coverage — then tells you exactly where the plan breaks, who
could plug each gap, and what a change would cost before you commit it.

Built for the Datastraw "Smart Roster Management System" assessment. Sample data is fictional:
33 people, 5 pods, 12 brands, 26 processes.

---

## What it does

- **Per-brand operating calendars** — 365 days, daily except public holidays, or Mon–Sat except
  public holidays. Any process can override its brand (Wildroot NDR is Mon–Sat while Wildroot CS
  runs 365).
- **Per-process staffing floors** — a default, per-weekday minima, and per-date minima
  (`2026-12-31=2` for a launch day).
- **Hard vs soft constraints** — approved leave, comp off, unavailability, weekly offs and brand
  calendars are hard. Preferred off days and even weekly-off spread are best-effort. Coverage
  outranks preference, and the roster says so instead of hiding it.
- **Conflict detection before publishing** — coverage gaps, processes with no assigned staff,
  single points of failure, weekly offs that collide with operating days, cross-brand moves,
  pending requests that overlap the roster, and preferences that could not be met.
- **Suggested cover** — deterministic candidate ranking (trained on the process → already works
  the brand → pod peer → relief pool → available), with a warning when the candidate has to be
  released from another brand.
- **Change simulator** — every proposed leave, force-off or assignment is re-solved across the
  whole month and the delta in criticals/warnings/coverage is shown before you apply it.
- **Manual edits that survive** — a manager decision is stored as a pin (force-off, or assign to a
  brand/process) and re-applied on every regeneration.
- **Comp-off accrual** — a `WORK_ON_OFF` pin on a configured weekly off (or a holiday that applies to
  that person's brands) earns one comp off, valid for 30 days. The balance is derived from pins minus
  approved comp-off days, shown per person, and flagged before it lapses.
- **Five roster levels** — company, pod, brand, process, person, plus a coverage matrix.
- **Exports** — roster CSV, coverage CSV, conflict CSV, full JSON workspace export/import.

---

## Quick start

Requires Node 18+ (or Bun). No environment variables, no backend, no database.

```bash
npm install
npm run dev        # http://127.0.0.1:5178
npm run build      # typecheck + production bundle in dist/
npm run preview    # serve the built bundle
```

With Bun (what this repo was developed against):

```bash
bun install
bun run dev
bun run check      # engine audit: builds 3 months, prints coverage + conflicts
```

The app stores its state in `localStorage`. **Configure → Data** has JSON export/import, a
"clear this month's pins" action and a reset to the sample dataset.

Two routes, both static: `/` is the product homepage (what the system does, the numbers it
checks, how a month runs), and `#/workspace` is the application itself. The wordmark in the
workspace rail returns to the homepage.

---

## Stack and structure

Vite + React 18 + TypeScript, hand-written CSS. No UI kit, no router, no state library. The
roster is **derived state**: a pure function of `AppData` + month. That single decision is why
"regenerate after a change" is free rather than a feature.

```
src/
├── types/index.ts        # domain model: pods, employees, brands, processes, roster, conflicts
├── data/seed.ts          # fictional 33-person sample dataset
├── engine/
│   ├── calendar.ts       # month dates, weekdays, holiday resolution, operating rules, floors
│   ├── scheduler.ts      # day statuses → per-brand allocation → one-hop and chain repair
│   ├── compoff.ts        # derived comp-off ledger: credits, 30-day validity, balance
│   └── validator.ts      # conflict objects, causes, candidate cover suggestions
├── store/
│   ├── store.tsx         # localStorage-backed React store
│   └── actions.ts        # leave/comp/unavailable, pins, draft simulation
├── components/
│   ├── RosterGrid.tsx    # month matrix (employee and coverage rows)
│   ├── CellInspector.tsx # day detail + edits + suggestions
│   ├── ConflictCard.tsx  # explained conflict + one-click cover
│   ├── ChangeSimulator.tsx
│   ├── Logo.tsx          # inline SVG mark (the favicon lives in public/logo.svg)
│   └── ui.tsx
├── views/
│   ├── Home.tsx          # marketing page at / (workspace is #/workspace)
│   ├── Overview.tsx  Roster.tsx  Coverage.tsx
│   ├── Conflicts.tsx People.tsx  Configure.tsx
│   └── Assumptions.tsx (rules drawer)
└── scripts/audit.ts      # headless engine check (`bun run check`)
```

`src/engine` has no React and no I/O. `scripts/audit.ts` imports it directly, which is also how the
numbers in this README were produced.

---

## Data model

| Entity | Fields that matter | Relationships |
| --- | --- | --- |
| **Pod** | `id, name, lead_employee_id` | Owns brands; provides the first pool of cover suggestions |
| **Employee** | `id, name, pod_id, role, default_weekly_offs[], preferences{preferred_off_days[], notes}, status, joined_on?, left_on?` | Belongs to one pod; rostered only inside the employment window |
| **Brand** | `id, name, code, operating_rule, pod_id, rule_changes[]` | Has many processes; one owning pod; dated rule changes apply from their date onwards |
| **Process** | `id, brand_id, name, operating_rule_override, min_headcount_default, day_specific_min_headcount{date\|weekday: n}` | Belongs to one brand; has many assignments |
| **Assignment** | `id, employee_id, brand_id, process_id, is_primary_owner` | Join table: employee ↔ process, with brand denormalised for fast grouping |
| **TimeOffEntry** | `id, employee_id, type(PLANNED_LEAVE\|COMP_OFF\|UNAVAILABLE), start_date, end_date, status(APPROVED\|PENDING)` | Belongs to an employee |
| **Holiday** | `id, date, name, applies_to_brand_ids[]` | Empty array = global; otherwise brand-scoped |
| **RosterOverride** | `id, date, employee_id, kind(FORCE_OFF\|ASSIGN_BRAND\|WORK_ON_OFF), brand_id?, process_id?, note?` | A manager pin for one employee on one day |
| **PublishedRoster** | `month, published_at, entries[], coverage_rate, blocker_count, critical_count` | Frozen copy of a signed-off solve, used only for the change log |
| **RosterEntry** *(derived)* | `date, employee_id, state, brand_id, process_ids[], pulled_from?, note?` | One row per employee per day |
| **CoverageCell** *(derived)* | `date, brand_id, process_id, operating, required, assigned, employee_ids[], primary_available` | The coverage ledger |
| **Conflict** *(derived)* | `code, severity, scope{date,pod,brand,process,employee}, root_cause, impact, impact_chain[], title, detail, suggestions[score, parts]` | Explained failure, never a silent repair |

Design notes:

- `AppData` is the only persisted document, in four explicit layers: **(1)** master rules (people,
  brands, processes, assignments, holidays, time off), **(2)** derived generated roster, **(3)**
  manual overrides/pins, **(4)** a frozen published snapshot. Roster entries and conflicts are never
  edited in place, so they cannot drift from the rules; publishing stores a copy instead of
  mutating the solve.
- Assignments carry `brand_id` as well as `process_id` so "who works this brand" is a cheap lookup,
  and a cross-brand pin can be validated in one step.
- A process's calendar is `override ?? brand.operating_rule`; the floor is
  `date override → weekday override → process default`.
- One employee works for **at most one brand per day**, and covers **every process they are trained
  on** in that brand. That is what makes a single-resource brand plausible: one person can satisfy
  CS and ACC floors on the same day.

---

## How a roster is generated

The scheduler is deterministic. Same data + same month → same roster, every time.

**Step A — resolve the calendar.** For each brand and process on each date: apply the operating
rule, close on applicable holidays (unless 365-day), and read the staffing floor. A closed process
produces a coverage cell with `required: 0` and a reason (`Closed Sundays`, `Holiday — Diwali`, …).

**Step B — resolve each person's day.** Approved time off first (leave / comp off / unavailable),
then a force-off pin, then fixed weekly offs. Everyone else is available.

**Step C — allocate.** Brands that operate that day are sorted by *slack* (eligible people minus
people needed). Each brand is solved as a small set-cover: while any process is below its floor,
pick the available candidate who covers the most unmet processes. Selection is lexicographic —
more processes covered always wins, and primary ownership, current run length, month workload and
reservation only order candidates that cover the same amount. (A blended score used to let a long
run subtract more than a process was worth and leave a needed cell empty.)

Before allocating, the solver also **reserves** anyone who is the only eligible cover for an
operating process today +1 or +2 days: spending the sole cover of a coming peak day is penalised,
never forbidden. An employee can only be placed once, so brands compete for shared people — the
multi-brand case is real, not decorative.

**Step D — repair, one hop then a chain.** If a brand is still short and someone is already working
another brand, that person is moved if the releasing brand stays above every floor. If it does not,
a **two-hop** move is attempted: a standby colleague who is trained for *every* process the mover
was holding backfills the releasing brand, and the mover crosses to the gap. The move is written on
the day as `pulled_from` plus a note naming the backfill, and the validator raises a
`MULTI_BRAND_IMPACT` warning.

**Step E — validate.** A separate pure module re-reads the entries and the coverage ledger and emits
conflicts with a cause (who is on leave, who is off, who is on another brand) and ranked cover
suggestions. It also checks invariants: no duplicate employee-days, no working entry without a
process, no process without an assignment.

**Step F — render.** The grid, coverage matrix, dashboard and exports all read the same immutable
roster object. Any edit to `AppData` re-runs A–E in a `useMemo`, so the month is always consistent.

### Where each layer lives

| Layer | Stored? | Rebuilt when? | Used for |
| --- | --- | --- | --- |
| Configured rules | Yes (`AppData`) | Edited in Configure / imported JSON | The only input the solver trusts |
| Generated roster | No | Every data or month change (memoised) | Grid, coverage matrix, KPIs, exports |
| Manual overrides | Yes (`AppData.overrides`) | Re-applied on every solve | Recorded manager decisions, per person per date |
| Published snapshot | Yes (`AppData.published`) | Only on publish/republish | Before → After change log |
| Validation report | No | Every solve | Typed conflicts with scope and cause |

### Constraint hierarchy

| Priority | Rule | Behaviour when it cannot be met |
| --- | --- | --- |
| 1 | Approved leave / comp off / unavailable | Hard block; gap is reported |
| 2 | Brand calendar (holidays, Sundays) | Process is closed; nothing to cover |
| 3 | Fixed weekly offs | Never overridden; gap + weekly-off-risk flag |
| 4 | One brand per person per day | Never double booked; overload is flagged |
| 5 | Process staffing floor | Critical `COVERAGE_GAP` with candidates |
| 6 | Primary owner preference | Tie-break in allocation |
| 7 | Preferred off days, even spread, less juggling | Info flags when unmet |

### Conflict taxonomy

| Code | Severity | Meaning |
| --- | --- | --- |
| `COVERAGE_GAP` | blocker | Operating process below its floor; includes assignee states, impact chain and scored cover options |
| `NO_ASSIGNMENTS` | blocker | Process exists with nobody assigned; every open day is uncovered |
| `OVERLAP` | blocker / warning | Duplicate employee-day, or a working entry with no process |
| `WORKING_ON_LEAVE` | critical | Working entry contradicts an approved absence (integrity check) |
| `SINGLE_POINT_OF_FAILURE` | warning | Exactly one person assigned to a process |
| `WEEKLY_OFF_RISK` | warning | Primary owner off on an operating weekday; names the expected cover chain |
| `MULTI_BRAND_IMPACT` | warning | Someone was released from brand A to protect brand B; lists the other brands they support |
| `CONSECUTIVE_DAYS` | warning | 7+ consecutive working days without a weekly off |
| `WEEKLY_OFF_FAIRNESS` | warning | Weekly-off counts spread by more than two days across the month |
| `PENDING_TIME_OFF` | warning | A pending request overlaps rostered days (not enforced until approved) |
| `MONTH_BOUNDARY` | info | An approved absence starts before or ends after the selected month |
| `MID_MONTH_RULE_CHANGE` | info | A brand calendar changed inside the month; states how many process-days opened/closed |
| `COMP_OFF_BALANCE` | warning / info | A rest day worked earned a comp off (30-day validity); warns before an unused credit lapses |
| `PREFERENCE_VIOLATION` | info | Preferred off day worked; aggregated per person for the month |
| `COVERED_BY_BACKUP` | info | Approved absence covered by a backup; floor met |

Every conflict is structured, not just text: `scope` (date, pod, brand, process, employee), a
one-line `root_cause`, an `impact` sentence and an `impact_chain` naming the other brands or people
that would also be affected. Cover candidates carry a deterministic score and the reasons for it
(trained on the process +100, already on the brand +80, relief pool +60, pod peer +50, cross-pod
+10, minus a fatigue penalty for the current run). The score ranks; it never overrides the hard
rules. CSV export includes scope, cause and impact.

---

## Views

- **Operational KPI strip** (every view) — coverage %, uncovered process-days, open flags,
  weekly-off spread, longest consecutive run. The five numbers an ops lead quotes in a stand-up.
- **Publish bar** (every view) — Draft / Published, coverage at sign-off, changes since publish, and
  Publish / Republish / Unpublish. Publishing keeps a frozen copy rather than rewriting the plan.
- **Overview** — coverage, blocking gaps, warnings, working days, brand-by-brand coverage (weakest
  first), "needs a decision" digest, weekly-off balance and closures/time-off for the month.
- **Roster** — five levels (Company, Pod, Brand, Process, Person). Employee cells show a brand code
  while working and compact status codes otherwise (`WO`, `PH`, `L`, `CO`, `UA`, `MO`, `NS`, `OF`);
  process cells show `GAP` or `assigned/required`. Sticky header and sticky person column. Click any
  cell for day detail, including current run length and scored cover options.
- **Coverage** — a process × date matrix with month coverage per process, filters by pod/brand, and
  a closed-day toggle.
- **Conflict centre** — every flag with blocker/critical/warning/info severity, scope, root cause,
  impact chain and scored cover candidates. "Pin cover" writes an override and the month re-solves.
- **Change log** — post-publish Before → After diff with the likely cause (leave approved, manager
  pin, reallocation, employment dates, calendar change).
- **People** — availability ledger, weekly-off counts and balance metre, employment dates,
  expandable day strip.
- **Configure** — pods, people (including join/leave dates), brands (including dated calendar
  changes), processes (weekday/date floors), assignments, time off, holidays, JSON import/export,
  clear pins and reset.
- **Assumptions & rules** (rail, bottom left) — the same rule set, in the product.

---

## Edge cases that break typical roster apps

| Case | What Rota Desk does |
| --- | --- |
| Brand changes its calendar mid-month | `Brand.rule_changes[]` resolves day by day; earlier days keep the old rule. An info flag states how many process-days opened and closed. |
| Employee joins or leaves mid-month | Optional `joined_on` / `left_on`; days outside the window are `NS`/`OF`, never allocated or counted. |
| Leave spans the month boundary (30 Jan → 3 Feb) | Time-off windows are absolute dates. Each month applies the visible days and raises `MONTH_BOUNDARY` so no boundary day is unexplained. |
| Cascading multi-brand impact | Cross-brand moves are only allowed if the releasing brand stays above every floor. The conflict names the person, the released brand and the other brands they support, so a second gap cannot appear silently. |
| Force-override vs. unexplained red cell | Every red cell has a scoped root cause, impact and scored candidates. Manager edits are pins with a written note; a weekly off can only be traded by an explicit `WORK_ON_OFF` pin. |
| Fatigue / 10–14 day runs | Weekly offs are hard by default. When a manager explicitly overrides one, the run is measured and `CONSECUTIVE_DAYS` fires at 7+ days; the KPI strip shows the longest run. The allocator also breaks ties toward shorter runs. |
| Fairness blindness | Weekly-off counts are compared across the month; a spread above two days raises `WEEKLY_OFF_FAIRNESS` naming both extremes. |
| Draft vs published drift | Publishing stores a frozen snapshot. Later rule/leave/pin edits produce a Before → After change log with the published version untouched. |
| Persistence gaps | The whole workspace is saved to localStorage on every change, with a visible save time, JSON export/import, schema migration on import and a one-click reset. |

---

## Demo script (3–5 minutes)

1. **Overview.** December 2026: 33 people, 12 brands, 749 of 752 staffing slots filled (99.6%),
   three blocking gaps, all on Wildroot CS. The KPI strip also shows a 2-day weekly-off spread and
   a 9-day longest run — both are real consequences of the sample data, not decoration.
2. **Roster → Company.** Find Devika Rao (WLD). 14–16 Dec is rose-tinted `PL`; the Wildroot process
   row is not visible at this level, so switch to **Brand → Wildroot** or **Process → Customer
   Service** and see `0/1` on those three days.
3. **Click 15 Dec on the CS row.** The inspector gives the root cause (both Devika Rao and Meghna
   Iyer are on approved leave), the impact and four scored candidates. Pick Pranav Reddy (already
   works Wildroot, 80+) and pin cover. The three blocking flags disappear; the pin is visible as a
   manager decision and the score explains why he ranked first.
4. **Conflict centre.** Filter blocking → zero. Switch to warnings and open the `CONSECUTIVE_DAYS`
   card: Devika's two manager-approved Sundays make a 9-day run (5–13 Dec), which is why the seed
   ships with two explicit `WORK_ON_OFF` pins. Next to it, `WEEKLY_OFF_FAIRNESS` names the person
   with the fewest offs and the person with the most.
5. **Change simulator** (Roster, below the grid). Choose Devika Rao, 17–18 Dec, approved leave,
   and watch the delta appear before applying: blocking delta, warnings and the new longest run are
   listed before you commit. The end date can cross into the next month.
6. **Coverage.** Show Vaya Skin CS: `2/2` on Mon/Tue/Fri (weekday floor), `1/1` elsewhere, and a
   closed cell on a holiday for a Mon–Sat brand.
7. **Configure → Processes.** Change Vaya CS's Friday floor to 3 and watch the gap appear
   immediately in Coverage. Change it back. Then **Configure → People** and change someone's
   weekly off; the month re-solves and any new risk appears at once.
8. **Publish → Change log.** Publish December (3 blocking gaps remain on the record). Then approve
   leave for a different person in Configure → Time off: the change log lists each affected day as
   `Working → Planned leave` with the cause, while the published snapshot stays as it was. Republish
   to reset the comparison.
9. **People.** Weekly-off balance and the per-person strip; **Roster CSV** export from the top bar.
10. **Mid-month edges.** Configure → Brands shows Kettle Black's 20 Dec calendar change; Configure →
    People shows Nandini Verma joining 15 Dec. Both are visible in the grid as newly open days and
    `NS` days respectively.

**Scenario 1 (single-resource brand owner unavailable):** step 2–3 above. The engine does not
quietly move the weekly off or cancel the leave; it reports the gap with candidates.

**Scenario 2 (1 of 3 on a multi-staff brand unavailable):** mark Nikita Shetty (Ibex ACC) on leave
for a Wednesday in the change simulator. Kabir Menon still covers his own process, the brand's
floor is unchanged, and no critical appears — only the existing single-point warnings for processes
that actually have one assignee.

**Scenario 3 (coverage rule change):** in Configure → Processes, give Loomcraft Customer Service a
`SAT 0` weekday floor; Saturdays close for that process only and the coverage matrix updates.

---

## Assumptions

These are also available in-product under **Assumptions & rules**.

1. **One working day = one slot.** No shift times, hours, half-days or WFH states.
2. **One brand per person per day.** Within that brand they cover every process they are trained on.
   A single-resource owner therefore satisfies multiple per-process floors on the same day.
3. **Weekly offs are fixed per person and hard.** They are not rotated or overridden per month; the
   roster flags a collision instead. Rotating patterns can be modelled by editing the pattern.
4. **Approved leave, comp off and unavailable are equivalent hard blocks** for coverage. The type is
   kept for reporting and approvals.
5. **Pending requests are not enforced.** They are surfaced as warnings when they overlap rostered
   days, so the roster shows the cost before approval.
6. **Holidays are global by default**, brand-scoped when listed. A 365-day process keeps operating on
   a holiday; every other rule closes.
7. **A process inherits its brand's calendar unless it declares an override.** Floors resolve as
   date override → weekday override → process default. `0` closes the process for that key.
8. **Primary owner ≠ manager.** It is a tie-break preference in allocation, not an authority.
9. **Backups and relief are ordinary assignments.** Anyone trained on a process is a legitimate
   candidate; the relief pool (Juniper) has no brand of its own.
10. **Preferences are advisory.** Preferred off days and balance are reported, never traded for
    coverage.
11. **Conflicts are never auto-resolved.** The solver may reallocate within the rules (including a
    cross-brand move that keeps both brands covered), but it never relaxes a leave, a weekly off or a
    staffing floor.
12. **Draft and published are separate layers.** Publishing freezes a copy of the solved month and
    every later edit becomes a Before → After delta with a likely cause. Republishing replaces the
    snapshot; unpublishing returns the month to draft. Publication does not block saving.
13. **Employment dates are optional.** Mid-month joiners/leavers are modelled with `joined_on` and
    `left_on`; outside the window the person is not rostered and does not count against coverage.
14. **Brand calendars can change mid-month.** A dated rule change applies from its date onwards;
    there is no retroactive rewrite of earlier days in the same month.
15. **Fatigue is reported, not optimised away.** Weekly offs are hard by default. A manager can
    explicitly override one (`WORK_ON_OFF`), which is recorded; runs of 7+ days become warnings and
    the solver only uses run length as a tie-break, never at the expense of coverage.
16. **State is local.** No accounts, no server, no PII. The dataset is fictional and resettable, and
    the browser copy survives refreshes but not cleared site data.
17. **The default month is the current month**; seed holidays cover 2026–2027 so any month is
    meaningful.

---

## Tell Us How You Think

**1. How did you model employees, brands, processes, pods, and their relationships?**
Pods own brands; employees belong to a pod; brands own processes; processes own staffing floors.
The many-to-many between people and processes is an `Assignment` row that also carries the brand and
an `is_primary_owner` flag. Time off is its own ledger keyed by employee and date range, and holidays
are a global-or-brand-scoped list. Manual decisions are a separate overlay of per-date pins rather
than edits to the roster, because the roster is derived. This keeps one source of truth (`AppData`),
makes regeneration idempotent, and means a manager's decision and the engine's decision are stored
in different places on purpose.

**2. How does your system generate a roster and determine whether it satisfies the constraints?**
For each date: resolve availability from approved time off, pins and weekly offs; resolve each
process's calendar and floor; allocate people to brands by scarcity, preferring primary owners;
repair cross-brand shortages only when the releasing brand stays covered. That produces a coverage
ledger with `required` and `assigned` per process-day. A separate validator re-reads the ledger and
the entries and emits typed conflicts with a severity, scope, root cause, impact chain and scored
candidates — it does not mutate anything. Its checks are numeric (assigned vs required), structural
(duplicate employee-days, working entries without a process, unassigned processes, work during an
approved absence), and behavioural (7+ day runs, weekly-off spread, pending requests, month-boundary
absences, mid-month calendar changes). Coverage rate is filled slots over operating slots, so closed
days never inflate the score. Publishing then freezes a copy of that result, and a pure diff compares
it with today's solve so drift is visible rather than implicit.

**3. How did you handle single-resource versus multi-employee brands?**
A single-resource owner is assigned to every process of the brand, and the allocation model lets one
person cover all of their trained processes in a brand on the same day. That mirrors reality: one
person doing CS and ACC for a small brand is not a double booking. Multi-employee brands assign
people per process, with primaries and backups, and can raise floors per process — Vaya Skin's CS is
shared by two people with a floor of 2 on Mon/Tue/Fri. The validator treats the two shapes
differently: a lone assignee becomes a single-point-of-failure warning, and a shared process is
counted per person, not per brand.

**4. What happens when someone who owns every process of a brand is unavailable on a working day?**
Their leave is hard, so every owned process that operates that day drops to an uncovered critical
with `0/1`. The conflict card names the cause and lists candidates in priority order: someone trained
on the process, someone already working the brand, a pod peer, then the relief pool. Pinning one of
them creates a per-date assignment override, and the month re-solves. If nobody is free, the card
says so and the manager has to change a floor, a leave or the plan — the system will not quietly
cancel the leave.

**5. How does it handle conflicting requirements or insufficient staffing?**
It refuses to produce a roster that claims to be valid. Every unmet requirement becomes an explained
conflict with a severity: critical for coverage, warning for fragility (single assignee, expected
cover chain, pending request, cross-brand move), info for things like preference misses and backup
cover. The conflict centre ranks by severity and date, shows the cause and ranked candidates, and
offers a one-click pin. Staffing floors and calendars are editable, so the manager can decide a floor
was wrong — but that is an explicit configuration change, logged in the data, not a solver trick.

**6. Which parts did you automate, and which did you leave under human control?**
Automated: calendar resolution, daily status resolution, allocation, coverage maths, conflict
detection, candidate ranking, regeneration after any edit, and exports. Human: operating calendars,
staffing floors, who is assigned and who is primary, leave approval, which candidate to pin, and
whether the plan is good enough to publish. That split is deliberate — coverage floors and client
commitments are commercial decisions, and leave approvals need policy context the tool does not
have. The tool's job is to make the consequences of those decisions immediate and legible.

**7. If the company doubled its team and brand count, what would you change?**
The model does not change: pods, brands, processes and assignments already scale, and the engine is
isolated from the UI. I would replace the greedy allocator with a min-cost max-flow or an ILP
(minimise uncovered slots, then cross-brand moves, then weekly-off imbalance) solved per pod or per
week to keep it fast; move `AppData` behind an API and Postgres; add authentication and roles (pod
lead drafts, ops manager publishes); version published rosters and diff them; add a skills matrix so
"trained" is data rather than an assignment; and add import from the HRIS plus notifications when a
published roster changes. The conflict vocabulary and coverage ledger would stay as they are, because
they are the contract between the engine and the humans.

**8. If you had one additional week, what would you improve first?**
One thing: correctness under scale and change. That means a proper optimiser (min-cost max-flow or an
ILP) with an explicit fairness objective, an alternative-plan comparison, and a test suite that
asserts engine invariants across a year of months and every seeded scenario (no duplicate
employee-days, no work during approved leave, no uncovered 365-day process without a flag, pins
stable under regeneration). The single-browser publish snapshot and change log are in this build, but
they are not multi-user: identities, approvals and an append-only audit trail need a server, roles
and an immutable version store. Shift-level time windows and a real skills matrix would come after
that; UI polish last.

---

## Approach note (short)

Rota Desk models the operation as pods → brands → processes → assignments, and treats the monthly
roster as derived state produced by a deterministic constraint solver. Each day resolves brand
calendars (including dated mid-month changes), staffing floors, employment windows and hard
availability first, then allocates people to brands by scarcity with coverage-first selection, a
fairness and next-day-reservation tie-break, and a one-hop-then-chain repair pass. A separate
validator converts every shortfall into
an explained, typed conflict with scope, root cause, impact chain and scored cover candidates.
Manual edits are stored as pins — never as edits to the roster — so they survive regeneration, and a
published snapshot sits alongside them so post-publish drift is shown as a Before → After log
rather than silently rewriting what the team was sent. The interface is a dense, print-like
operations console: KPI strip, draft/published state, sticky month matrix, and a day inspector that
shows the cause before the cure.

---

## Checks performed

- `bun run typecheck` — clean (TypeScript strict, no unused locals/params).
- `bun run build` — typecheck + Vite production build succeeds.
- `bun run check` (headless engine audit, seed data):
  - Dec 2026: 749/752 slots covered (99.6%), **3 blockers** (Wildroot CS, 14–16 Dec), 0 critical,
    22 warnings, 8 info; weekly-off spread 2, longest run 9 days. The three blockers are the
    deliberate double-leave in the sample data; the long run comes from the two seeded
    `WORK_ON_OFF` pins.
  - Jan 2027: 100% coverage, 0 blockers, 22 warnings, 4 info, spread 0, longest run 6.
  - Apr 2026: 100% coverage, 0 blockers, 19 warnings, 3 info, spread 0, longest run 6.
  - Vaya Skin CS week of 7 Dec: `2/2` Mon/Tue/Fri, `1/1` on other operating days — weekday floors
    apply as configured.
- Browser preview on `127.0.0.1:5178` (Vite, no console errors):
  - KPI strip renders 99.6%, 3 uncovered process-days, 25 open flags, 2-day off spread, 9-day run.
  - Roster at Company level renders 33 rows × 31 dates (1,023 cells) with `WO`, `PH`, `L`, `CO`,
    `NS` codes; Brand → Wildroot → CS shows `GAP` on 14–16 Dec.
  - The 15 Dec gap inspector shows the root cause naming both people on leave and four scored
    candidates (Pranav Reddy 80, Zoya Sheikh 80, Nandini Verma 60, Vaibhav Joshi 50).
  - Publishing December succeeds (`PUBLISHED · 5 Dec · 11:15 PM · 99.6% coverage at sign-off`).
  - Adding a leave through Configure → Time off produced two change-log lines with Before → After
    (`Working · Marigold & Co → Planned leave`, `Available, unassigned → Working · Marigold & Co`),
    the likely causes, and no console errors.
- Not exercised in the browser: clicking a cover candidate to pin it, the simulator's Apply step,
  weekly-off override, brand rule-change editor, CSV downloads, import/export and reset. Their
  logic is covered by the typecheck, the engine audit and the rendered data above, but those
  controls were not clicked.

**Not done:** deployment, approvals workflow, shift-level scheduling, multi-user auth, automated
browser tests. The app is static and can be deployed as-is.

---

## Deploying

The build output in `dist/` is static. Any static host works — Vercel, Netlify, Cloudflare Pages, or
Freebuff Sites. Build command `npm run build`, output directory `dist`. No environment variables or
server are required.

## Submission checklist (fill in before sending)

- [ ] Working application URL: `<deployed URL>`
- [ ] GitHub repository: `<repo URL>`
- [ ] Demo video (3–5 min): follow the script above
- [ ] Approach note: the section above
- [ ] LinkedIn profile: `<your profile>`

Sample data: fictional. Names, brands and leave records are invented.
