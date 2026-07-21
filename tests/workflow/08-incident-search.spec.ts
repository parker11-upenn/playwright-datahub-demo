/**
 * Scenario 8 — Reviewer searches the linked incident by ID from the dashboard.
 * User: Reviewer, run as SELF (parker11).
 *
 * The stage suite's 08-incident-search.spec.js is unfinished — it piles on
 * Advanced Search filters (date/category/action/policy) AND an ID search and,
 * per its own comment, "gets stuck because I'm adding too many filters". This
 * does the plain goal: Search tab → Incident Search by id → verify the incident
 * appears in the results grid.
 *
 * Searches the SECOND incident from scenario 7 (the linked one); falls back to
 * the first incident if run standalone without a linked id.
 *
 * Standalone: INCIDENT_ID=<n> npx playwright test 08-incident-search
 */

import { test, expect } from '@playwright/test';
import { openAsSelf } from '../helpers/roleSession';
import { searchIncidentById } from '../helpers/incidentSections';
import { readState, requireState } from './fixtures/testState';

test.setTimeout(10 * 60 * 1000);

test.describe('Scenario 8 — Search', () => {
  test('reviewer searches the linked incident by ID', async ({ browser }) => {
    const target = readState().linkedIncidentId || requireState('incidentId');

    const { context, page } = await openAsSelf(browser);
    try {
      const found = await searchIncidentById(page, target);
      expect(found, `incident #${target} should appear in the search results`).toBe(true);
      console.log(`✓ Scenario 8 complete — found incident #${target} via ID search`);
    } finally {
      await context.close();
    }
  });
});
