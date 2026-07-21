# DataHub Demo — Multi-Scenario Workflow Tests

A 9-scenario Playwright suite that mirrors the sequential incident workflow run against
the real CHAS DataHub, adapted for the **demo** environment
(`chas-stage.collegehouses.upenn.edu/chasdatahub-demo`).

Each scenario is a focused test file (`tests/workflow/01…09`), they share one incident
through the run, and they can also be run individually.

> **Deep reference:** the helpers in `tests/helpers/` carry extensive inline comments
> documenting every hard-won selector, the demo's quirks, and the reasons behind each
> design decision. Read those if a test breaks or the app changes —
> `incidentSections.ts` and `roleSession.ts` especially.

## Requirements

- Node.js (v18+ recommended)
- npm
- A PennKey account with access to the CHAS DataHub demo (you log in manually — see Auth)

## Setup

### 1. Install dependencies

```bash
npm install
npx playwright install
```

### 2. Authenticate (once per session lifetime)

The suite runs against your captured PennKey session in `auth.json` (Playwright
`storageState`). There is **no username/password in a `.env`** — you log in by hand:

```bash
npm run auth
```

This opens a browser. Complete **PennKey + Duo** yourself; the session is saved to
`auth.json`. Re-run this whenever tests start failing with
*"Session expired — run `npm run auth`"* (the PennKey session lasts hours to a few days).

> The tests never type your password. Only `npm run auth` involves credentials, entered
> by you in the browser.

## How roles work (important)

The suite drives two roles without ever re-entering a password, by minting fresh
ColdFusion sessions from your saved PennKey session (see `tests/helpers/roleSession.ts`):

| Real app | Demo user | How |
|---|---|---|
| Report Writer | **DEMO RA** | "Log in on behalf" |
| Reviewer | **AMBER PALOSANTO** (House Director) — scenarios 2–4 | "Log in on behalf" |
| Reviewer | **You** (parker11, System Manager) — scenarios 5–9 | your own session |

**Why the reviewer changes identity mid-suite:** scenario 5 must cite a policy, which the
demo only allows against a real Penn student — and a student-bearing incident cannot be
opened by an "on behalf" session (a demo defect). So scenarios 5–9 run the reviewer as
*you* (self), which can open student incidents. This is explained in detail in the header
comments of `tests/workflow/05-incident-policies.spec.ts` and `tests/helpers/roleSession.ts`.

## Scenarios

| # | File | User | What it does |
|---|---|---|---|
| 1 | `01-incident-creation` | Report Writer | Create an incident — location, people (4 sub-forms), summary with P-Numbers, asset upload — and submit |
| 2 | `02-incident-review-sendback` | Reviewer | Send the incident back to the writer with a reason |
| 3 | `03-incident-asset-deletion` | Report Writer | Delete the asset, reply to the reviewer's note, re-submit |
| 4 | `04-incident-actions` | Reviewer | Confirm with a category, apply actions, delete some |
| 5 | `05-incident-policies` | Reviewer (self) | Add a student, cite policies + a response, then delete them all |
| 6 | `06-incident-archive` | Reviewer (self) | Re-toggle Facilities/Residential, mass-archive, un-archive |
| 7 | `07-incident-linking` | Both roles | Writer creates a 2nd incident; reviewer confirms and links it to the first |
| 8 | `08-incident-search` | Reviewer (self) | Search the linked incident by ID from the dashboard |
| 9 | `09-incident-settings` | Reviewer (self) | Open Incident Settings, search a user, grant access |

## How tests share data

Scenarios share one incident via `.test-state.json` (created/cleared automatically by
scenario 1). It holds the incident id, its start date, the asset doc id, and the linked
(second) incident id. Scenario 1 resets this file at the start of a run.

## Running the tests

### The whole suite, in order

```bash
npm run workflow
```

Runs `tests/workflow/01…09` sequentially (`--workers=1`). Takes several minutes; it
creates and submits **real incidents** in the demo, and drives two on-behalf roles.

### A single scenario

Scenarios 2–9 depend on an incident from an earlier scenario. Run one standalone against
an existing incident with `INCIDENT_ID`:

```bash
# e.g. re-run the actions scenario against incident 5250
INCIDENT_ID=5250 npx playwright test tests/workflow/04 --project=chromium
```

Scenario 1 creates a fresh incident and needs no `INCIDENT_ID`.

### Verify the role-switching mechanism only (no incidents created)

```bash
npm run workflow:role
```

### Watch it happen

Tests run **headed** by default (`headless: false`), so a browser window opens as they run.

## Flakiness & retries

The demo/stage server drops connections intermittently and occasionally throws transient
error pages. The config retries failed tests **twice** by default so a transient drop
self-recovers.

⚠️ **When debugging a scenario that creates data (1, 3, 7), disable retries** — a retry
re-runs the whole test and creates duplicate incidents/links:

```bash
RETRIES=0 npx playwright test tests/workflow/07 --project=chromium
```

## Project layout

```
tests/workflow/01…09-*.spec.ts     ← the 9 scenarios
tests/workflow/role-session.spec.ts ← proves the role-switch mechanism
tests/workflow/fixtures/testState.ts ← shared .test-state.json helpers
tests/helpers/roleSession.ts        ← per-role session minting (the key mechanism)
tests/helpers/incidentSections.ts   ← all section/modal helpers (start here)
tests/helpers/incidentHelpers.ts    ← navigation + wizard basics
tests/fixtures/assets/test-evidence.png ← upload fixture
auth.json                           ← your captured PennKey session (npm run auth)
.test-state.json                    ← shared incident id between scenarios (auto-managed)
```

## Debugging

1. Read the error — it names the scenario, the helper, and the step.
2. Check `.test-state.json` for the incident id in play.
3. Re-run the one scenario with `RETRIES=0` and `--headed` to watch it.
4. Screenshots for failures land in `test-results/`.
5. If you see *"Log in with your PennKey"* or a session error, run `npm run auth`.

## Where this deliberately differs from the real app's suite

The demo isn't identical to production. Documented, intentional deviations (details in the
relevant scenario's header comment):

- Scenario 1 omits a real student (a student would block the on-behalf writer from
  reopening the incident in scenario 3).
- Scenario 4 applies only **email-safe** actions — the demo would otherwise send real
  student emails and campus-partner referrals.
- Scenarios 5–9 run the reviewer as **self** (student/citation constraint above).
- Scenarios 8 and 9 implement the plain goal (search by ID; grant access) rather than the
  production suite's larger, unfinished versions.
