/**
 * Cross-scenario state, mirroring the stage suite's `.test-state.json` approach.
 *
 * Scenarios 2-9 act on the incident created in scenario 1, and each scenario is
 * meant to be runnable as its own `npx playwright test` invocation. In-memory
 * sharing cannot survive that, so the incident id goes to a file.
 */

import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'fs';
import path from 'path';

const STATE_FILE = path.join(process.cwd(), '.test-state.json');

export interface TestState {
  /** Incident created in scenario 1 — the subject of scenarios 2-6, 8, 9. */
  incidentId?: string;
  /** Its start date, used to locate it in date-filtered grids. */
  incidentStartDate?: string;
  /** Second incident from scenario 7, linked to the first. */
  linkedIncidentId?: string;
  /** docId of the asset uploaded in scenario 1 — scenario 3 deletes it. */
  assetDocId?: string;
}

export function readState(): TestState {
  if (!existsSync(STATE_FILE)) return {};
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as TestState;
  } catch {
    return {};
  }
}

/** Merge and persist. Partial so each scenario writes only what it learned. */
export function saveState(patch: TestState): TestState {
  const next = { ...readState(), ...patch };
  writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
  return next;
}

export function clearTestState(): void {
  if (existsSync(STATE_FILE)) unlinkSync(STATE_FILE);
}

/**
 * Read a required value, failing with an actionable message rather than letting
 * a later assertion fail confusingly against the wrong incident.
 */
export function requireState<K extends keyof TestState>(key: K): NonNullable<TestState[K]> {
  const override = process.env[key === 'incidentId' ? 'INCIDENT_ID' : ''];
  const value = override || readState()[key];
  if (!value) {
    throw new Error(
      `Missing "${key}" in .test-state.json — run the earlier scenarios first, ` +
        `or set INCIDENT_ID=<n> to run this scenario standalone.`,
    );
  }
  return value as NonNullable<TestState[K]>;
}
