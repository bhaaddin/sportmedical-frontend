# SportMedical Frontend: Improvement Plan

Baseline measured on 2026-12-02 at commit `bb7225b` (main) in a clean cloud checkout.

## 1. Baseline stats

| Metric | Value now | Target |
|---|---|---|
| Source size | 219 source files, ~67.5k lines TS/TSX | (not a goal in itself) |
| Typecheck (`tsc -b`) | 0 errors, 14.9 s | stays at 0 |
| Lint (`oxlint`) | 0 errors, **98 warnings** | **0 warnings**, then fail CI on warnings |
| Tests (`vitest`) | 96 files, **1,243 passing**, 0 failing, 83 s | +150 targeted tests, under 60 s |
| Build (`vite build`) | ok in 1.7 s, chunk-size warning | no chunk over 250 kB (gzip under 80 kB) |
| Largest JS chunks | `index` 479 kB (150 kB gz), `TrainingLoad` 384 kB (110 kB gz), `heic-to` 2.9 MB (lazy) | `index` under 250 kB, charts split |
| `any` usages | 36 | under 5 |
| Silent-failure audit (`eng/audit-silent-failures.cjs`) | **13 queries with no error UI** | 0 |
| Write-shape audit (`eng/check-write-shapes.cjs`) | 1 finding | 0 |
| Status-table check (`eng/check-status-table.cjs`) | **cannot run**: hardcoded Windows path `C:/Users/Matko/...` | runs on CI |
| Files over 750 lines | 10 (largest: `IntakeQuestionnaire.tsx`, 2,287 lines) | none over 600 |

### Lint warnings by rule

| Count | Rule | What it means |
|---|---|---|
| 56 | `no-unused-vars` | dead code |
| 27 | `react(set-state-in-effect)` | extra cascading renders; possible flicker and stale-data bugs |
| 9 | `only-export-components` | breaks Fast Refresh during development |
| 3 | `exhaustive-deps` | possible stale-closure bugs |
| 2 | `immutability` | mutating state or props |
| 1 | `purity` | `Date.now()` in render (`PatientDetails.tsx:205`) |

### Silent queries (data fails to load with no error shown to the user)

- `AppointmentDetail.tsx`: activitiesQuery, profileQuery
- `grid/AppointmentButton.tsx`: nameQuery
- `grid/AppointmentHoverCard.tsx`: patientQuery, activitiesQuery
- `AppointmentLinkPage.tsx`: calendarsQuery
- `CalendarGridPage.tsx`: servicesQuery, publicClinicQuery
- `ClinicServicesPage.tsx`: activitiesQuery, calendarsQuery
- `DayOverviewPage.tsx`: activitiesQuery
- `WorkingHoursPage.tsx`: weekA, weekB

## 2. Plan, in priority order

Each phase is one PR. A PR merges only when typecheck, lint, tests and the `eng/` audits are green, and when every number in the table above is the same or better.

### Phase 1: Correctness (highest user impact)
1. Connect error states for the 13 silent queries. Reuse the existing error pattern that the `OK` queries already use; do not write a new one. Add one test per query that mocks a failed response and asserts that a message appears.
2. Fix the `check-write-shapes` finding.
3. Fix the 3 `exhaustive-deps`, 2 `immutability` and 1 `purity` warnings. These are possible real bugs.
4. Make `check-status-table.cjs` take its contract path from an argument or environment variable instead of `C:/Users/Matko/...`, then add all three `eng/` audits to `ci.yml`.

### Phase 2: Performance
1. Split `recharts` out of `TrainingLoad` (384 kB) with a lazy-loaded chart component.
2. Find what makes up the 479 kB `index` chunk (`npx vite-bundle-visualizer`) and lazy-load the routes and heavy MUI pieces that are not needed on first paint.
3. Add a bundle-size budget check to CI so chunk sizes cannot grow back unnoticed.
4. Speed up the test suite: 27% of its time is environment setup. Run pure logic tests in `node` instead of `jsdom`.

### Phase 3: Maintainability
1. Clear the 56 `no-unused-vars` warnings and fix the 9 `only-export-components` warnings.
2. Refactor the 27 `set-state-in-effect` cases to derive values during render. Add a test before changing each one.
3. Split the 10 largest files, starting with `IntakeQuestionnaire.tsx` (2,287 lines): move each step into its own component and each validation into a tested pure function.
4. Bring `any` down from 36 to under 5 by using the existing `zod` schemas in `src/api`.
5. Make `oxlint` fail on warnings (`--deny-warnings`) once the count reaches 0.

### Phase 4: Features (only after phases 1 to 3)
Pick these from the product backlog, not by volume. Each feature gets tests and keeps every metric green.

## 3. Why there are no "1,000,000 new functions"
Adding code does not improve a system; it adds bugs and slows builds. The numbers above are what measures progress. The goal is fewer warnings, fewer silent failures, smaller bundles and more tests that catch real bugs.

## 4. Not covered yet
The backend (`SportMedical.Diagnostics`, .NET) and `sportmedical-api` are not reachable from this cloud session, so this plan covers only the frontend. Once access is granted, the same before/after process applies to them: `dotnet build`, MSTest counts, `Architecture.Tests`, and the `.agent/state/project-state.json` stats.
