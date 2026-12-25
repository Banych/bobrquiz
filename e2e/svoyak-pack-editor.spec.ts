import { expect, test, type Page } from '@playwright/test';
import { untilInteractive } from './support/until-interactive';

/** Needs the test host's user id in SVOYAK_HOST_IDS; see README.md. */

const QUESTION = 'What do beavers build?';
const packOf = (...cells: { question: string; answer: string }[]) =>
  JSON.stringify({
    title: 'E2E pack',
    rounds: [
      {
        name: 'Round 1',
        themes: [
          {
            name: 'Beavers',
            cells: cells.map((cell, at) => ({
              ...cell,
              price: (at + 1) * 100,
            })),
          },
        ],
      },
    ],
  });
const FIRST = { question: QUESTION, answer: 'Dams' };
const SECOND = { question: 'What is their home called?', answer: 'A lodge' };

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const save = (page: Page) => button(page, 'Save the pack');
const pasteBox = (page: Page) => page.getByLabel('Pack as text');

let packId: string | undefined;

test.beforeEach(async ({ page }) => {
  packId = undefined;
  await page.goto('/host/svoyak');
  await page.getByRole('link', { name: 'New pack' }).click();
  await expect(page.getByLabel('Name of the pack')).toHaveValue('New pack');
  await untilInteractive(pasteBox(page));
});

test.afterEach(async ({ page }) => {
  if (packId) await page.request.delete(`/api/svoyak/packs/${packId}`);
});

/** Saves the new pack and remembers it for the cleanup. */
const saveNew = async (page: Page) => {
  await save(page).click();
  await page.waitForURL(/\/packs\/(?!new)/);
  packId = page.url().split('/').pop();
};

test('a pasted pack is edited, saved and keeps its ticks', async ({ page }) => {
  await pasteBox(page).fill(packOf(FIRST, { ...SECOND, answer: '' }));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Beavers, 100').click();
  await page.getByRole('checkbox', { name: 'I checked the facts' }).click();
  await saveNew(page);

  await page.reload();
  await expect(button(page, 'Beavers, 100, checked')).toBeVisible();
  await expect(button(page, 'New game')).toBeDisabled();
  const mistake = button(page, 'Beavers, 200, has a mistake');
  await untilInteractive(mistake);
  await mistake.click();
  await page.getByLabel('Answer', { exact: true }).fill('A lodge');
  await save(page).click();
  await expect(button(page, 'New game')).toBeEnabled();

  await page.getByText('Paste a whole pack').click();
  await pasteBox(page).fill(packOf(SECOND, FIRST));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Replace').click();
  await expect(button(page, 'Beavers, 200, checked')).toBeVisible();
  await expect(button(page, 'Beavers, 100')).toBeVisible();
});

test('pasted text that is not in the editor cannot be lost', async ({
  page,
}) => {
  await expect(save(page)).toBeEnabled();
  await pasteBox(page).fill(packOf(FIRST));
  await expect(save(page)).toBeDisabled();
  await expect(
    page.getByText('Put the pasted text into the editor first, or clear it')
  ).toBeVisible();

  await button(page, 'All games').click();
  await expect(page.getByText('Leave without saving?')).toBeVisible();
  await button(page, 'Cancel').click();

  const asked = page.waitForEvent('dialog');
  const reload = page.reload({ timeout: 5000 }).catch(() => undefined);
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await reload;
  await expect(pasteBox(page)).toHaveValue(packOf(FIRST));

  await button(page, 'Clear the text').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Clear the text' })
    .click();
  await expect(pasteBox(page)).toHaveValue('');
  await expect(save(page)).toBeEnabled();

  // The pack's own text holds nothing new, also after a change in the grid
  await button(page, 'Show this pack as text').click();
  await expect(pasteBox(page)).toHaveValue(/"title": "New pack"/);
  await page.getByLabel('Name of the pack').fill('Renamed');
  await expect(save(page)).toBeEnabled();
});
