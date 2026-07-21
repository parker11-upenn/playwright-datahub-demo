/**
 * Rich section fillers for the workflow suite, matching the coverage of the
 * stage suite's 01-incident-creation spec.
 *
 * All selectors below were verified against the demo. Where the demo differs
 * from stage it is called out inline.
 */

import { Page, expect } from '@playwright/test';

/** College houses — select[name="LocID"] on the wizard, #buildingName in student search. */
export const HOUSES = {
  duBois: '57',
  harnwell: '53',
  harrison: '54',
  hill: '60',
  gutmann: '67',
  ware: '29',
  /** Stouffer: Mayer Hall — the reviewer's own house; see workflow spec header. */
  stouffer: '50',
  riepe: '38',
} as const;

/** Queue tabs on the incidents dashboard, and the grid each one owns. */
export const QUEUES = {
  Unsubmitted: { tab: '#Unsubmitted-tab', table: '#dataTable1' },
  Queued: { tab: '#Queued-tab', table: '#dataTable4' },
  New: { tab: '#New-tab', table: '#dataTable3' },
  Open: { tab: '#Open-tab', table: '#dataTable2' },
  Pinned: { tab: '#Pinned-tab', table: '#dataTable5' },
  // NB: the Archived tab id is lowercase, unlike every other tab.
  Archived: { tab: '#archived-tab', table: '#dataTable6' },
} as const;

/** The Search tab (scenario 8) — not a queue, so it is kept separate. */
export const SEARCH_TAB = '#search-tab';

export type QueueName = keyof typeof QUEUES;

/**
 * Open an incident from a queue, mirroring the stage suite's navigateToIncident:
 * click the queue tab, filter the grid by incident number, click the row link.
 *
 * Filtering matters — the grids paginate at 10 rows, so an incident can be
 * present but on page 2 and invisible to a naive row lookup.
 */
/**
 * Go to the dashboard, switch to a queue, and filter its grid by incident id.
 *
 * The dashboard and its DataTables both render asynchronously, so every step
 * waits for a real signal — clicking the tab too early silently lands on a pane
 * that has no filter box yet.
 */
async function openQueueFiltered(
  page: Page,
  incidentId: string,
  queue: QueueName,
): Promise<void> {
  // IMPORTANT: DataTable element ids (#dataTable2 etc.) are ROLE-DEPENDENT — the
  // reviewer's on-behalf dashboard numbers its grids differently from the admin's,
  // and low-privilege roles only get a subset. So navigation must key off the
  // stable tab id (#Queued-tab, #Open-tab, …) and the generic `.tab-pane.active`,
  // never a hardcoded table id.
  //
  // The dashboard polls constantly and its DataTables render lazily, so the
  // filter input intermittently never appears on a given load. A fresh dashboard
  // load usually fixes it — so retry the WHOLE navigation, not just the tab click.
  const filter = page.locator('.tab-pane.active input[type="search"]').first();
  const tab = page.locator(QUEUES[queue].tab);

  let lastErr: unknown;
  for (let nav = 0; nav < 3; nav++) {
    try {
      await page.getByRole('link', { name: 'Incidents' }).click();
      await tab.waitFor({ state: 'visible', timeout: 30000 });

      // Clicking the tab races Bootstrap's pane activation; wait for active.
      for (let attempt = 0; attempt < 3; attempt++) {
        await tab.click();
        const active = await tab
          .evaluate((el) => el.classList.contains('active') || el.getAttribute('aria-selected') === 'true')
          .catch(() => false);
        if (active) break;
        await page.waitForTimeout(1500);
      }

      await filter.waitFor({ state: 'visible', timeout: 15000 });
      await filter.fill(incidentId);
      await page.waitForTimeout(2000);
      return;
    } catch (err) {
      lastErr = err;
      // Reload the dashboard from scratch before retrying.
      await page.goto(`${APP_BASE}/views/incidents/dsp_index.cfm?m=1&s=1`, {
        waitUntil: 'domcontentloaded',
      }).catch(() => {});
      await page.waitForTimeout(3000);
    }
  }
  throw lastErr;
}

export async function navigateToIncident(
  page: Page,
  incidentId: string,
  queue: QueueName,
): Promise<void> {
  await openQueueFiltered(page, incidentId, queue);

  // Scope to the active pane, not a table id (ids are role-dependent).
  const link = page.locator('.tab-pane.active table.dataTable')
    .getByRole('link', { name: incidentId }).first();
  await link.waitFor({ state: 'visible', timeout: 15000 });
  await link.click();

  // The detail view errors out for on-behalf sessions on incidents involving a
  // real Penn student — fail with that context rather than a blank timeout.
  await page.waitForTimeout(4000);
  if (page.url().includes('dsp_appError')) {
    throw new Error(
      `Opening incident ${incidentId} hit dsp_appError. If this incident involves a ` +
        `real Penn student, on-behalf sessions cannot open it — see HANDOFF.md.`,
    );
  }
}

const APP_BASE = 'https://chas-stage.collegehouses.upenn.edu/chasdatahub-demo';

/**
 * Open an incident's detail view directly by URL — the robust, queue-independent
 * way to reopen a confirmed incident.
 *
 * Everything else proved flaky on the reviewer's on-behalf dashboard: the
 * New/Open DataTables grids render lazily and often come up blank; the Search
 * tab hits an app bug (duplicate #incID → blank submit → CF error) and then an
 * "access denied" on the result even for the incident owner. Direct navigation
 * to dsp_add_incident.cfm works for all queue states. (It still errors for
 * incidents involving a real Penn student — see HANDOFF.md — but the workflow
 * suite never creates those.)
 */
export async function openIncidentDetail(
  page: Page,
  incidentId: string,
  strqueue: QueueName = 'Open',
): Promise<void> {
  const url =
    `${APP_BASE}/views/incidents/dsp_add_incident.cfm` +
    `?incID=${incidentId}&m=1&s=8&t=&confirm=1&strqueue=${strqueue}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  if (page.url().includes('appError') || page.url().includes('error.cfm')) {
    throw new Error(`Opening incident ${incidentId} hit an app error page: ${page.url()}`);
  }
  // The detail view is confirmed loaded once its tab strip is present.
  await page.locator('#incident-review-tab').waitFor({ state: 'visible', timeout: 20000 });
}

/** Is an incident present in a given queue's grid? Re-reads from the server. */
export async function isInQueue(
  page: Page,
  incidentId: string,
  queue: QueueName,
): Promise<boolean> {
  await openQueueFiltered(page, incidentId, queue);
  return page
    .locator('.tab-pane.active table.dataTable')
    .getByRole('link', { name: incidentId })
    .first()
    .isVisible()
    .catch(() => false);
}

/**
 * Find which queue an incident currently sits in. Its state changes as it moves
 * through the workflow (Queued → New on confirm → Open on first interaction),
 * so scenarios that don't know the exact state can locate it robustly.
 */
export async function findIncidentQueue(
  page: Page,
  incidentId: string,
  candidates: QueueName[] = ['Queued', 'New', 'Open', 'Unsubmitted', 'Archived'],
): Promise<QueueName | null> {
  for (const q of candidates) {
    if (await isInQueue(page, incidentId, q)) return q;
  }
  return null;
}

/** Close whichever sub-form modal is currently open. */
async function closeOpenModal(page: Page): Promise<void> {
  const closer = page.locator('.modal.show .btn-close').first();
  if (await closer.isVisible({ timeout: 2000 }).catch(() => false)) {
    await closer.click();
  }
  await page.locator('.modal.show').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
}

/** Open a People sub-form by its button label. */
async function openSubForm(page: Page, name: string): Promise<void> {
  await page.locator('#people-involved-tab').click();
  await page.getByRole('button', { name, exact: false }).first().click();
  await page.locator('.modal.show').waitFor({ state: 'visible', timeout: 10000 });
}

/** 1. Location, Date & Time. */
export async function fillLocationDateTime(
  page: Page,
  opts: { houseId: string; date: Date },
): Promise<string> {
  await page.locator('#date-time-tab').click();
  await page.locator('#incidentDate').waitFor({ state: 'visible', timeout: 10000 });

  const d = opts.date;
  const pad = (n: number) => String(n).padStart(2, '0');
  const value =
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  await page.locator('#incidentDate').fill(value);

  await page.locator('#location1').check({ force: true });
  await page.locator('#LocID').selectOption(opts.houseId);
  // The house dropdown drives dependent fields via a change handler that
  // selectOption alone does not always trigger.
  await page.locator('#LocID').dispatchEvent('change');

  await page.locator('#save_dateTime').click();
  await page.waitForTimeout(2000);
  return value;
}

/**
 * 2a. A real Penn student, found by room.
 * Demo room labels are plain numbers ("402"), unlike stage's "GUTM 0201".
 */
export async function addStudentByRoom(
  page: Page,
  opts: { buildingId: string; room: string },
): Promise<string> {
  await openSubForm(page, 'Search Student');
  await page.getByRole('button', { name: /Search By Room/i }).first().click();

  await page.locator('#buildingName').selectOption(opts.buildingId);
  await page.locator('#buildingName').dispatchEvent('change');
  await page.locator('#roomList').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('#roomList').selectOption({ label: opts.room });
  await page.getByRole('button', { name: 'Search', exact: true }).first().click();

  const card = page.locator('#searchRoomResults .card').first();
  await card.waitFor({ state: 'visible', timeout: 15000 });
  const who = (await card.innerText()).replace(/\s+/g, ' ').trim();

  await card.getByRole('button', { name: 'ADD' }).click();
  await page.waitForTimeout(1500);
  await closeOpenModal(page);
  return who;
}

/** 2b. University personnel (police, fire, facilities, …). */
export async function addUniversityPersonnel(
  page: Page,
  p: { firstName: string; lastName: string; type: string; email?: string; phone?: string; details?: string },
): Promise<void> {
  await openSubForm(page, 'University Personnel');
  await page.locator('#upfirstnameInput').fill(p.firstName);
  await page.locator('#uplastnameInput').fill(p.lastName);
  if (p.email) await page.locator('#upemailInput').fill(p.email);
  if (p.phone) await page.locator('#upphoneInput').fill(p.phone);
  if (p.details) await page.locator('#otherinfo').fill(p.details);
  await page.locator(`input[name="othertype"][value="${p.type}"]`).check({ force: true });
  await page.locator('#addupButton1').click();
  await page.waitForTimeout(1500);
  await closeOpenModal(page);
}

/**
 * 2c. A CHAS/RHS team member, found by name (department optional).
 *
 * This search only covers HOUSE staff — CHAS Admin users (Ryan Parker,
 * Daniel Thomas) return no results even though dept 90 "CHAS Admin" exists in
 * the dropdown. House Directors such as Alize Roberson are findable.
 * Departments in the demo: 90 CHAS Admin, 9 Gregory, 11 Harnwell, 5 Stouffer.
 */
export async function addChasTeamMember(
  page: Page,
  p: { firstName: string; lastName: string; deptId?: string },
): Promise<void> {
  await openSubForm(page, 'CHAS/RHS Team Member');
  await page.locator('#stafffirstnameInput').fill(p.firstName);
  await page.locator('#stafflastnameInput').fill(p.lastName);
  if (p.deptId) await page.locator('#ChasdeptID').selectOption(p.deptId);
  await page.locator('#searchCHASButton').click();

  const add = page.locator('#addUserButton0');
  const found = await add.waitFor({ state: 'visible', timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  if (!found) {
    throw new Error(
      `CHAS/RHS search returned no match for "${p.firstName} ${p.lastName}"` +
        `${p.deptId ? ` in dept ${p.deptId}` : ''}. Note this search covers house staff ` +
        `only — CHAS Admin users are not findable here.`,
    );
  }
  await add.click();
  await page.waitForTimeout(1500);
  await closeOpenModal(page);
}

/** 2d. Non-Penncard person. A Person Classification radio is REQUIRED. */
export async function addNonPenncardPerson(
  page: Page,
  p: {
    firstName: string; lastName: string;
    classification: 'Visitor/Guest' | 'Parent/Family';
    email?: string; phone?: string; cellPhone?: string; address?: string; notes?: string;
  },
): Promise<void> {
  await openSubForm(page, 'Non-Penncard Persons');
  await page.locator('#npfirstnameInput').fill(p.firstName);
  await page.locator('#nplastnameInput').fill(p.lastName);
  if (p.email) await page.locator('#npemailInput').fill(p.email);
  if (p.phone) await page.locator('#npphoneInput').fill(p.phone);
  if (p.cellPhone) await page.locator('#npcellphoneInput').fill(p.cellPhone);
  if (p.address) await page.locator('#npaddressInput').fill(p.address);
  if (p.notes) await page.locator('#npotherinfo').fill(p.notes);
  await page.locator(`input[name="npothertype"][value="${p.classification}"]`).check({ force: true });
  await page.locator('#addnpButton1').click();
  await page.waitForTimeout(1500);
  await closeOpenModal(page);
}

/** 2e. None / Unknown person description. */
export async function addNoneUnknown(page: Page, description: string): Promise<void> {
  await openSubForm(page, 'None/Unknown');
  await page.locator('#unotherinfo').fill(description);
  await page.locator('#addunButton1').click();
  await page.waitForTimeout(1500);
  await closeOpenModal(page);
}

/**
 * 3. Summary, with P-Numbers inserted for every involved person.
 *
 * The P-Number accordions live in #accordionPersonnel and only render for
 * person categories that actually have people — an incident with no people
 * shows no accordions at all. Each `button.person-id` carries data-personid
 * and appends its P-Number into the description when clicked.
 */
export async function fillSummaryWithPNumbers(page: Page, narrative: string): Promise<string[]> {
  await page.locator('#incident-description-tab').click();
  await page.locator('#incidentDescriptionTextarea').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('#incidentDescriptionTextarea').fill(narrative);

  const inserted: string[] = [];
  const headers = page.locator('#accordionPersonnel .accordion-button');
  for (let i = 0; i < (await headers.count()); i++) {
    await headers.nth(i).click();
    await page.waitForTimeout(800);

    const chips = page.locator('#accordionPersonnel button.person-id:visible');
    for (let j = 0; j < (await chips.count()); j++) {
      const chip = chips.nth(j);
      const pid = await chip.getAttribute('data-personid');
      await chip.click();
      await page.waitForTimeout(500);
      if (pid) inserted.push(pid);
    }
  }

  await page.locator('#save_description').click();
  await page.waitForTimeout(2000);
  return inserted;
}

/**
 * 4. Upload an asset and give it a display name.
 *
 * #fileInput is hidden behind a drag/drop zone, so set files on it directly.
 * #selectedFileName_0 does not exist until a file is selected, then appears
 * pre-filled with the original filename.
 *
 * Returns the asset's docId, which scenario 3 needs in order to delete it.
 */
export async function uploadAssetNamed(
  page: Page,
  filePath: string,
  displayName: string,
  opts: { restrictToFullAccess?: boolean } = {},
): Promise<string> {
  await page.locator('#incident-attachment-tab').click();
  await page.locator('#uploadFilesButton').waitFor({ state: 'visible', timeout: 10000 });

  await page.locator('#fileInput').setInputFiles(filePath);
  await page.locator('#selectedFileName_0').waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('#selectedFileName_0').fill(displayName);
  if (opts.restrictToFullAccess) await page.locator('#restrictCheckbox').check({ force: true });
  await page.locator('#uploadFilesButton').click();

  // Verify against re-fetched state rather than the upload banner.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#incident-attachment-tab').click();
  const trash = page.locator('i.delete-icon[data-page="AttachmentTab"]').first();
  await trash.waitFor({ state: 'visible', timeout: 20000 });
  const docId = await trash.getAttribute('data-docid');
  if (!docId) throw new Error('Asset uploaded but no data-docid found on its delete control');
  return docId;
}

/** Names shown in the Uploaded Files list. */
export async function listAssetNames(page: Page): Promise<string[]> {
  await page.locator('#incident-attachment-tab').click();
  await page.waitForTimeout(1500);
  return page.evaluate(() =>
    [...document.querySelectorAll('i.delete-icon[data-page="AttachmentTab"]')]
      .map((i) => (i.closest('li, .card, tr, div')?.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean),
  );
}

/**
 * Delete an attached asset. Pass a docId to target a specific one, otherwise the
 * first is deleted. Verifies the asset is really gone by re-reading after reload
 * rather than trusting the dialog.
 */
export async function deleteAsset(page: Page, docId?: string): Promise<void> {
  await page.locator('#incident-attachment-tab').click();

  const trash = docId
    ? page.locator(`i.delete-icon[data-page="AttachmentTab"][data-docid="${docId}"]`)
    : page.locator('i.delete-icon[data-page="AttachmentTab"]').first();
  await trash.waitFor({ state: 'visible', timeout: 15000 });
  await trash.click();

  const confirm = page.locator('#confirmDeleteAttachmentBtn');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();
  await page.waitForTimeout(2500);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#incident-attachment-tab').click();
  await page.waitForTimeout(2000);

  const selector = docId
    ? `i.delete-icon[data-page="AttachmentTab"][data-docid="${docId}"]`
    : 'i.delete-icon[data-page="AttachmentTab"]';
  await expect(page.locator(selector), 'asset should be gone after deletion')
    .toHaveCount(0, { timeout: 20000 });
}

/** docIds of the assets currently attached. */
export async function listAssetDocIds(page: Page): Promise<string[]> {
  await page.locator('#incident-attachment-tab').click();
  await page.waitForTimeout(1500);
  return page.evaluate(() =>
    [...document.querySelectorAll('i.delete-icon[data-page="AttachmentTab"]')]
      .map((i) => i.getAttribute('data-docid') || '')
      .filter(Boolean),
  );
}

/**
 * Reply to a note in the Notes tab.
 *
 * `noteType` matches the note's data-notetype — the send-back note the reviewer
 * writes in scenario 2 is "MessageReportWriter".
 */
export async function replyToNote(
  page: Page,
  noteType: string,
  replyText: string,
): Promise<void> {
  await page.locator('#incident-notes-tab').click();

  const replyBtn = page.locator(`button.reply-button[data-notetype="${noteType}"]`).first();
  await replyBtn.waitFor({ state: 'visible', timeout: 20000 });
  await replyBtn.click();

  const box = page.locator('#replyText');
  await box.waitFor({ state: 'visible', timeout: 15000 });
  await box.fill(replyText);
  await page.locator('#submitNotesReply').click();

  await expect(page.locator('#successNoteReplyMessage')).toBeVisible({ timeout: 20000 });
}

/**
 * Full text of the notes grid, with reply threads expanded.
 *
 * Replies are collapsed behind a "Show Replies (n)" link inside the note's own
 * cell, so the reply text is NOT in the grid until those are clicked.
 */
export async function readNotesTable(page: Page): Promise<string> {
  await page.locator('#incident-notes-tab').click();
  await page.waitForTimeout(2000);

  // Expand every reply thread before reading.
  const showReplies = page.getByText(/show replies/i);
  for (let i = 0; i < (await showReplies.count()); i++) {
    await showReplies.nth(i).click().catch(() => {});
    await page.waitForTimeout(600);
  }

  return page
    .locator('#notesTable')
    .innerText()
    .then((t) => t.replace(/\s+/g, ' '))
    .catch(() => '');
}

/**
 * Action-modal checkboxes (`#selectPeopleModal`) grouped by email safety.
 *
 * ☢️  NEVER check these — they send real email or grant real people access:
 *   Communications   76 (H&S Policy Email), 75 (Student Meeting Email)
 *   Other Actions    46 (Email to Student)
 *   Refer to Partners (action2-checkbox) 14,13,77,12,18,10,9,28,11,30
 *
 * The values below are the safe, non-distributing ones (Office Consultation +
 * Other Actions minus Email-to-Student). See HANDOFF.md for the full taxonomy.
 */
export const SAFE_ACTIONS = {
  officeConsultation: ['38', '73', '52', '53', '74', '31', '47', '54', '55', '56', '57', '58', '59', '60', '78', '29'],
  otherActions: ['62', '61', '15', '50', '43', '1', '63', '36', '34', '16', '64', '65', '66', '67', '72', '68', '69'],
} as const;

/** Action values that must never be checked (send email / grant access). */
export const UNSAFE_ACTIONS = ['76', '75', '46', '14', '13', '77', '12', '18', '10', '9', '28', '11', '30'];

/**
 * Reviewer: confirm a queued incident with a category, moving it into New.
 * Category `6` (Facilities/Residential Services) is the only non-sensitive one,
 * which keeps a House Director reviewer's access intact.
 */
export async function confirmIncidentWithCategory(page: Page, alliedCatId: string): Promise<void> {
  await page.locator('#incident-review-tab').click();
  const cat = page.locator(`input[name="AlliedCatID"][value="${alliedCatId}"]`);
  await cat.waitFor({ state: 'visible', timeout: 15000 });
  await cat.check({ force: true });

  await page.locator('#submit_queued_incd').click();
  await page.locator('#confirmActionBtn').click();
  await page.waitForTimeout(4000);
}

/**
 * Reviewer: open the action modal, select all involved people, check a set of
 * SAFE action checkboxes, and submit.
 *
 * Guards against ever checking an email/access control: throws if asked to.
 * Returns the values it actually applied.
 */
export async function applyActions(page: Page, actionValues: string[]): Promise<string[]> {
  const unsafe = actionValues.filter((v) => UNSAFE_ACTIONS.includes(v));
  if (unsafe.length) {
    throw new Error(
      `applyActions refused: values ${unsafe.join(', ')} send email or grant access. ` +
        `See UNSAFE_ACTIONS / HANDOFF.md.`,
    );
  }

  await page.locator('#incident-action-tab').click();
  await page.locator('i.fa-paper-plane[data-bs-target="#selectPeopleModal"]').first().click();
  const modal = page.locator('#selectPeopleModal');
  await modal.waitFor({ state: 'visible', timeout: 15000 });
  // The modal needs a moment to become interactive — the very first interaction
  // is otherwise swallowed and never registers.
  await page.waitForTimeout(1500);

  // The checkboxes carry a direct `change` handler; Playwright's click toggles
  // them, but the deterministic approach is to SET checked and dispatch `change`
  // ourselves (idempotent — never accidentally toggles an already-on box off).
  const setChecked = async (box: ReturnType<Page['locator']>, what: string) => {
    await box.evaluate((el: HTMLInputElement) => {
      if (!el.checked) {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await expect(box, `${what} should be checked`).toBeChecked({ timeout: 5000 });
  };

  // Select every involved person first (selecting a person can re-render the
  // action list, so actions are set and re-verified afterwards).
  const people = modal.locator('input.person-checkbox');
  const peopleCount = await people.count();
  for (let i = 0; i < peopleCount; i++) {
    await setChecked(people.nth(i), `person #${i}`);
  }

  const applied: string[] = [];
  for (const v of actionValues) {
    const box = modal.locator(`input.action-checkbox[value="${v}"]`);
    if ((await box.count()) === 0) continue;
    await setChecked(box, `action ${v}`);
    applied.push(v);
  }
  if (applied.length === 0) {
    throw new Error('applyActions: none of the requested action checkboxes were found in the modal');
  }
  // Re-verify actions survived any re-render triggered by later selections.
  for (const v of applied) {
    await expect(
      modal.locator(`input.action-checkbox[value="${v}"]`),
      `action ${v} should still be checked at submit`,
    ).toBeChecked({ timeout: 5000 });
  }

  // #confirmSubmit is unreliable — the stage suite needs a double-click plus a
  // JS-dispatch fallback to get it to fire. Mirror that, then confirm the modal
  // actually closed.
  const submit = page.locator('#confirmSubmit');
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeEnabled();
  await submit.click({ clickCount: 2, delay: 100 });
  if (await modal.isVisible().catch(() => false)) {
    await page.evaluate(() => {
      const btn = document.querySelector('#confirmSubmit') as HTMLElement | null;
      if (btn) {
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        btn.click();
      }
    });
  }
  await expect(modal).toBeHidden({ timeout: 20000 });
  return applied;
}

/** Read the applied actions listed on the Action tab (label → data-actionid). */
export async function listAppliedActions(page: Page): Promise<{ id: string; text: string }[]> {
  await page.locator('#incident-action-tab').click();
  await page.waitForTimeout(2000);
  return page.evaluate(() =>
    [...document.querySelectorAll('i.delete-icon[data-page="ActionTab"]')].map((i) => ({
      id: i.getAttribute('data-actionid') || '',
      text: (i.closest('li,.card,tr,div')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    })),
  );
}

/**
 * Delete up to `count` applied actions. Verifies each is gone by its data-actionid.
 * Returns the ids actually deleted.
 */
export async function deleteActions(page: Page, count: number): Promise<string[]> {
  await page.locator('#incident-action-tab').click();
  await page.waitForTimeout(1000);
  const rows = () => page.locator('i.delete-icon[data-page="ActionTab"]');
  const deleted: string[] = [];

  for (let i = 0; i < count; i++) {
    const before = await rows().count();
    if (before === 0) break;

    const trash = rows().first();
    const actionId = await trash.getAttribute('data-actionid');
    await trash.click({ force: true });

    const confirm = page.locator('#confirmDeleteButton');
    await confirm.waitFor({ state: 'visible', timeout: 10000 });
    await confirm.click();

    // The same action applied to multiple people yields multiple rows sharing a
    // data-actionid, so verify by the TOTAL row count dropping by one rather than
    // by that id disappearing.
    await expect
      .poll(async () => rows().count(), { timeout: 10000 })
      .toBe(before - 1);
    if (actionId) deleted.push(actionId);
    await page.waitForTimeout(800);
  }
  return deleted;
}

/**
 * Set a modal checkbox that carries a `change` handler (person/action/policy
 * boxes). Setting `checked` + dispatching `change` is deterministic where clicks
 * are unreliable. NOT for "Select All" toggles — those need a real click.
 */
async function setCheckboxChecked(box: ReturnType<Page['locator']>, what: string): Promise<void> {
  await box.evaluate((el: HTMLInputElement) => {
    if (!el.checked) {
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await expect(box, `${what} should be checked`).toBeChecked({ timeout: 5000 });
}

/**
 * Dismiss a stray Bootstrap modal backdrop. Closing one modal and immediately
 * acting can leave a `.modal-backdrop` that intercepts clicks, so clear it before
 * the next interaction.
 */
async function clearStrayBackdrop(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (!document.querySelector('.modal.show')) {
      document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
      document.body.classList.remove('modal-open');
      document.body.style.removeProperty('overflow');
      document.body.style.removeProperty('padding-right');
    }
  });
}

/**
 * Click a delete trash icon and confirm via a modal button, verifying the row
 * count drops. Bounded waits so a missing confirm modal fails fast.
 */
async function deleteRowAndConfirm(
  page: Page,
  rowSelector: string,
  confirmButtonId: string,
): Promise<boolean> {
  const before = await page.locator(rowSelector).count();
  if (before === 0) return false;

  await clearStrayBackdrop(page);
  await page.locator(rowSelector).first().click({ force: true });

  const confirm = page.locator(`#${confirmButtonId}`);
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();

  await expect.poll(() => page.locator(rowSelector).count(), { timeout: 12000 }).toBe(before - 1);
  await page.waitForTimeout(600);
  return true;
}

/** Click a finicky submit button: double-click plus a JS-dispatch fallback. */
async function robustSubmit(
  page: Page,
  button: ReturnType<Page['locator']>,
  buttonId: string,
  modal: ReturnType<Page['locator']>,
): Promise<void> {
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  await button.click({ clickCount: 2, delay: 100 });
  if (await modal.isVisible().catch(() => false)) {
    await page.evaluate((id) => (document.getElementById(id) as HTMLElement | null)?.click(), buttonId);
  }
  await expect(modal).toBeHidden({ timeout: 20000 });
}

/**
 * Cite policy violations against the involved people (scenario 5).
 *
 * ⚠️ Policies can only be cited against REAL PENN STUDENTS — the citation people
 * list (`GetCitationTabAllPeopleCheckBox`) is empty otherwise, and the modal
 * rejects the submit with "select at least one person". The incident must have a
 * student, which means it cannot be opened by an on-behalf session — run scenario
 * 5 as SELF (`openAsSelf`). See HANDOFF.md.
 *
 * `policyValues` are `input.policy-checkbox` values, e.g. '16' Noise, '15'
 * Disruptive Behavior.
 */
export async function addPolicy(page: Page, policyValues: string[]): Promise<void> {
  await page.locator('#incident-policy-tab').click();
  await page.locator('i.fa-file-signature').first().click();
  const modal = page.locator('#AddPolicy');
  await modal.waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1500);

  // "Select All" has a CLICK-cascade handler that marks the individual people as
  // selected — a JS change-dispatch sets the box but does NOT fire the cascade,
  // so the app sees no person selected. Use a real click.
  const selectAll = modal.locator('#selectPolicyPeople');
  await selectAll.click({ force: true });
  await expect(selectAll).toBeChecked({ timeout: 5000 });

  for (const v of policyValues) {
    const box = modal.locator(`input.policy-checkbox[value="${v}"]`);
    if ((await box.count()) === 0) throw new Error(`policy value ${v} not found in Add Policy modal`);
    await setCheckboxChecked(box, `policy ${v}`);
  }

  await robustSubmit(page, modal.locator('#confirmPolicySubmit'), 'confirmPolicySubmit', modal);
}

/** Number of cited-policy rows currently on the incident. */
export async function countPolicies(page: Page): Promise<number> {
  await page.locator('#incident-policy-tab').click();
  await page.waitForTimeout(1500);
  return page.locator('i.delete-icon[data-page="PolicyTab"]').count();
}

/**
 * Add a policy response (a sanction) to the cited policies. Required before an
 * incident with policies can be archived.
 */
export async function addPolicyResponse(page: Page): Promise<void> {
  await page.locator('#incident-policy-tab').click();
  await page.locator('i[data-bs-target="#responseMultipalModal"]').first().click();
  const modal = page.locator('#responseMultipalModal');
  await modal.waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1500);

  // Pick a citation (skip the placeholder option 0 when possible).
  await modal.locator('#CitationsID').selectOption({ index: 1 })
    .catch(() => modal.locator('#CitationsID').selectOption({ index: 0 }));
  await setCheckboxChecked(
    modal.locator('input.responseMultiple-radio[name="responseMultipleGroup"]').first(),
    'response option',
  );
  const deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  await modal.locator('#sanctionMultipleDeadline').fill(deadline);
  await modal.locator('#saveMultipleResponse').click();
  await expect(modal.locator('#policyResponseMultipleSuccessMessage')).toBeVisible({ timeout: 15000 });

  await modal.locator('button[data-bs-dismiss="modal"], button.btn-close').first().click().catch(() => {});
  await expect(modal).toBeHidden({ timeout: 10000 }).catch(() => {});
}

/** Delete every policy response. Verifies by the row count dropping. */
export async function deleteAllPolicyResponses(page: Page): Promise<number> {
  const sel = '#policyResponseContainer .delete-icon[data-page="PolicyResponseTab"]';
  let deleted = 0;
  for (let guard = 0; guard < 10; guard++) {
    if (!(await deleteRowAndConfirm(page, sel, 'confirmDeletePolicyResponseButton'))) break;
    deleted++;
  }
  return deleted;
}

/**
 * Delete every cited policy. Verifies by the row count dropping. Leaving zero
 * policies clears the "outstanding sanction" state so the incident can archive.
 */
export async function deleteAllPolicies(page: Page): Promise<number> {
  await page.locator('#incident-policy-tab').click();
  await page.waitForTimeout(1000);
  const sel = 'i.delete-icon[data-page="PolicyTab"]';
  let deleted = 0;
  for (let guard = 0; guard < 12; guard++) {
    if (!(await deleteRowAndConfirm(page, sel, 'confirmDeletePolicyButton'))) break;
    deleted++;
  }
  return deleted;
}

/** Open the red "Incident Actions" dropdown on the detail view. */
async function openIncidentActionsMenu(page: Page): Promise<void> {
  await clearStrayBackdrop(page);
  const btn = page.locator('.dropdown .btn.btn-danger.dropdown-toggle').first();
  await btn.waitFor({ state: 'visible', timeout: 15000 });
  await btn.click();
  await page.locator('.dropdown-menu.show').waitFor({ state: 'visible', timeout: 10000 });
}

/**
 * Incident Actions → Send Back To Queue. Moves a confirmed incident back to the
 * Queued state so its category can be re-toggled and re-confirmed.
 */
export async function sendBackToQueue(page: Page): Promise<void> {
  await openIncidentActionsMenu(page);
  await page.locator('#returnto_queued_incd').click();
  const confirm = page.locator('#confirmActionBtn');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();
  await page.waitForTimeout(4000);
}

/**
 * Re-confirm a queued incident with the Facilities/Residential Services category
 * (the "toggle facilities/residential services" step). The category checkbox and
 * `#NonNote` only exist while the incident is in Queued.
 */
export async function toggleFacilitiesAndConfirm(page: Page, note?: string): Promise<void> {
  await page.locator('#incident-review-tab').click();
  const cat = page.locator('input[name="AlliedCatID"][value="6"]');
  await cat.waitFor({ state: 'visible', timeout: 15000 });
  await cat.evaluate((el: HTMLInputElement) => {
    if (!el.checked) {
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  const noteBox = page.locator('#NonNote');
  if (note && (await noteBox.isVisible({ timeout: 3000 }).catch(() => false))) {
    await noteBox.fill(note);
  }

  await page.locator('#submit_queued_incd').click();
  const confirm = page.locator('#confirmActionBtn');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();
  await page.waitForTimeout(4000);
}

/**
 * Mass-archive an incident from the Open grid: filter to it, tick its archive
 * checkbox, click Mass Archive, confirm. Uses the role-agnostic active pane;
 * the checkbox/button carry the grid's numeric table id (verified `tableNumber2`
 * for the admin/self Open grid).
 */
export async function massArchiveFromOpen(page: Page, incidentId: string): Promise<void> {
  await openQueueFiltered(page, incidentId, 'Open');

  // Scope to the active pane: each queue's grid has its OWN archive checkbox and
  // Mass Archive button (table-id tableNumber2/3/…), and the hidden ones from
  // other tabs also match an unscoped selector.
  const pane = page.locator('.tab-pane.active');
  const checkbox = pane.locator(`input[name^="archive_tableNumber"][value="${incidentId}"]`);
  await checkbox.waitFor({ state: 'visible', timeout: 15000 });
  await checkbox.check({ force: true });

  await pane.locator('button[name="MassArchiveIncident"]').first().click();
  const confirm = page.locator('#confirmActionMassArchiveBtn');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();
  await page.waitForTimeout(3000);
}

/**
 * Un-archive an incident: open it from the Archived tab, Incident Actions →
 * Un-Archive, confirm. Returns it to the Open tab.
 */
export async function unArchive(page: Page, incidentId: string): Promise<void> {
  await navigateToIncident(page, incidentId, 'Archived');
  await openIncidentActionsMenu(page);
  await page.locator('.dropdown-menu.show')
    .getByRole('button', { name: /un-?archive/i }).first().click();
  const confirm = page.locator('#confirmArchiveActionBtn');
  await confirm.waitFor({ state: 'visible', timeout: 15000 });
  await confirm.click();
  await page.waitForTimeout(3000);
}

/**
 * Search the dashboard's Search tab for an incident by id and return whether it
 * appears in the results grid (scenario 8).
 *
 * NB: two elements share id="incID" (the Search-tab input + the top-right global
 * "Search IR" box); the app's `#searchIncident` handler reads it unscoped, so
 * both are filled to avoid a blank submit (CF error). This only READS results —
 * clicking a result to OPEN it can 500 with "access denied", which is a separate
 * app quirk we deliberately don't exercise here.
 */
export async function searchIncidentById(page: Page, incidentId: string): Promise<boolean> {
  await page.getByRole('link', { name: 'Incidents' }).click();
  const tab = page.locator(SEARCH_TAB);
  await tab.waitFor({ state: 'visible', timeout: 30000 });
  for (let i = 0; i < 3; i++) {
    await tab.click();
    const active = await tab
      .evaluate((el) => el.classList.contains('active') || el.getAttribute('aria-selected') === 'true')
      .catch(() => false);
    if (active) break;
    await page.waitForTimeout(1500);
  }

  const pane = page.locator('.tab-pane.active');
  await pane.locator('#incID').waitFor({ state: 'visible', timeout: 20000 });
  await page.evaluate((id) => {
    document.querySelectorAll('[id="incID"]').forEach((el) => {
      const input = el as HTMLInputElement;
      input.value = id;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, incidentId);

  await pane.locator('#searchIncident').click();

  const resultLink = pane.locator('#resultsTable').getByRole('link', { name: incidentId }).first();
  return resultLink
    .waitFor({ state: 'visible', timeout: 20000 })
    .then(() => true)
    .catch(() => false);
}

/**
 * Grant a CHAS staff member access to the incident via Incident Settings
 * (scenario 9): open the settings modal, search the person by name, add them,
 * and confirm they appear in "People with Current Access".
 *
 * Returns the current-access text for assertion. Idempotent-ish: re-granting an
 * already-listed person is harmless.
 */
export async function grantIncidentAccess(
  page: Page,
  person: { firstName: string; lastName: string; expectName: RegExp },
): Promise<string> {
  await openIncidentActionsMenu(page);
  await page.locator('#btn_systemSettings').click();
  await page.locator('#SystemSettingsfirstnameInput').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);

  await page.locator('#SystemSettingsfirstnameInput').fill(person.firstName);
  await page.locator('#SystemSettingslastnameInput').fill(person.lastName);
  await page.locator('#SystemSettingsSearchCHASButton').click();

  // The search is async (shows a "Processing…" spinner); wait for a result tile.
  await page.locator('#addSystemUserButton0').waitFor({ state: 'visible', timeout: 25000 });
  await page.locator('#addSystemUserButton0').click();
  await page.waitForTimeout(2500);

  // Expand "People with Current Access" and confirm the grantee is listed.
  await page.locator('button', { hasText: /People with Current Access/i }).first().click();
  await page.waitForTimeout(2000);
  const currentAccess = (await page.locator('.modal.show').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await expect(page.locator('.modal.show'), `${person.lastName} should have access`)
    .toContainText(person.expectName, { timeout: 10000 });

  // Close the settings modal.
  await page.locator('.modal.show .btn-close, .modal.show .modal-footer button:has-text("Close")')
    .first().click().catch(() => {});
  await page.locator('.modal.show').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
  return currentAccess;
}

/** Open Incident Actions → Link Details, and expand the Linked IR Trail. */
async function openLinkDetailsModal(page: Page): Promise<void> {
  await openIncidentActionsMenu(page);
  await page.locator('#btn_linkIncidentDetails').click();
  await page.locator('#linkIncID').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);
  const trail = page.locator('button.accordion-button', { hasText: /Linked IR Trail/i });
  if (await trail.count()) {
    await trail.first().click().catch(() => {});
    await page.waitForTimeout(1000);
  }
}

async function closeLinkModal(page: Page): Promise<void> {
  await page.locator('.modal.show .modal-footer button', { hasText: /close/i }).first()
    .click().catch(() => {});
  await page.locator('.modal.show').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
}

/**
 * Link another incident to the one currently open (scenario 7).
 * Enter the target incident's id and save; verifies the Linked IR Trail then
 * lists it. Linking is mutual — the two incidents reference each other.
 */
export async function addIncidentLink(page: Page, targetIncidentId: string): Promise<void> {
  await openLinkDetailsModal(page);
  await page.locator('#linkIncID').fill(targetIncidentId);
  await page.locator('#LinkSaveButton').click();
  await page.waitForTimeout(3000);

  // Re-expand the trail (the save may collapse it) and confirm the link is listed.
  const trail = page.locator('button.accordion-button', { hasText: /Linked IR Trail/i });
  if (await trail.count()) {
    await trail.first().click().catch(() => {});
    await page.waitForTimeout(1000);
  }
  await expect(
    page.locator('.modal.show'),
    `Linked IR Trail should list incident ${targetIncidentId}`,
  ).toContainText(new RegExp(`linked to Incident:\\s*${targetIncidentId}`, 'i'), { timeout: 10000 });

  // Close the modal so later Incident Actions clicks aren't blocked by its backdrop.
  await closeLinkModal(page);
}

/**
 * Delete all incident links from `incidentId`. Each delete fires a native
 * `confirm()` dialog and persists server-side, but the modal DOM is stale
 * afterwards — so the detail view is reopened by URL between deletions. Bounded.
 */
export async function deleteAllIncidentLinks(page: Page, incidentId: string): Promise<number> {
  let deleted = 0;
  for (let guard = 0; guard < 10; guard++) {
    await openLinkDetailsModal(page);
    const buttons = page.locator('.link-delete-button');
    if ((await buttons.count()) === 0) {
      await closeLinkModal(page);
      break;
    }
    page.once('dialog', (d) => d.accept());
    await buttons.first().click({ force: true });
    await page.waitForTimeout(3500);
    await closeLinkModal(page);
    deleted++;
    // Reopen fresh so the next iteration reads the updated trail.
    await openIncidentDetail(page, incidentId, 'Open');
  }
  return deleted;
}

/**
 * Reviewer action: send a queued report back to its writer with a reason.
 * The report leaves the reviewer's Queued grid and returns to the writer.
 */
export async function sendBackToReportWriter(page: Page, reason: string): Promise<void> {
  const sendBack = page.locator('#sendback_queued_incd');
  await sendBack.waitFor({ state: 'visible', timeout: 15000 });
  await sendBack.click();

  const reasonBox = page.locator('#send_back_to_rw_reason');
  await reasonBox.waitFor({ state: 'visible', timeout: 15000 });
  await reasonBox.fill(reason);

  await page.locator('#btnsendbackToRWIncident').click();
  await expect(reasonBox).not.toBeVisible({ timeout: 20000 });
}

/** 5. Submit from Review & Submit. Uses the confirm modal's button id. */
export async function submitIncidentReport(page: Page): Promise<void> {
  await page.locator('#incident-review-tab').click();
  const submit = page.locator('#submit_unsubmitted_incd');
  await submit.waitFor({ state: 'visible', timeout: 20000 });
  await submit.click();

  const confirm = page.locator('#confirmActionBtn');
  await confirm.waitFor({ state: 'visible', timeout: 10000 });
  await confirm.click();

  await expect(
    page.getByText(/incident submited successfully|incident submitted successfully/i).first(),
  ).toBeVisible({ timeout: 20000 });
}
