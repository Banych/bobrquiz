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

test('a link on the answer is checked, tested and saved', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>The player</p>' })
  );
  await pasteBox(page).fill(packOf(FIRST));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Beavers, 100').click();
  const link = page.getByLabel(/^Link for the answer/);
  await link.fill('http://example.com');
  await expect(
    page.getByText('The link must start with https://')
  ).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(button(page, 'Test link')).toHaveCount(0);

  await link.fill('https://youtu.be/dQw4w9WgXcQ');
  const start = page.getByLabel('Start, in seconds');
  const end = page.getByLabel('End, in seconds');
  await start.fill('42');
  await end.fill('40');
  await expect(
    page.getByText('The end must come after the start')
  ).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await end.fill('55');

  await button(page, 'Test link').click();
  const preview = page.getByRole('dialog');
  const player = preview.locator('iframe');
  await expect(player).toHaveAttribute('src', /start=42&end=55$/);
  await expect(player).toBeInViewport({ ratio: 1 });
  await expect(preview.getByText('Dams')).toBeVisible();
  await preview.getByRole('button', { name: 'Close' }).click();

  await saveNew(page);
  await page.reload();
  const cell = button(page, 'Beavers, 100');
  await untilInteractive(cell);
  await cell.click();
  await expect(link).toHaveValue('https://youtu.be/dQw4w9WgXcQ');
  await expect(start).toHaveValue('42');
  await expect(end).toHaveValue('55');
});

test('a normal question becomes a gift with points', async ({ page }) => {
  await pasteBox(page).fill(packOf(FIRST));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Beavers, 100').click();
  const points = page.getByLabel('Points of the gift, plus or minus');
  await expect(points).toHaveCount(0);
  const kind = page.getByRole('combobox', { name: 'Kind of question' });
  await kind.click();
  await page.getByRole('option', { name: 'Beaver’s Gift' }).click();
  await page.getByLabel('Answer', { exact: true }).fill('');
  await expect(page.getByText('Empty means the price: 100')).toBeVisible();
  await points.fill('100001');
  await expect(points).toHaveAttribute('aria-invalid', 'true');
  await points.fill('50');
  await button(page, 'Plus or minus').click();
  await expect(points).toHaveValue('-50');

  await saveNew(page);
  await page.reload();
  const gift = button(page, 'Beavers, 100, Beaver’s Gift');
  await untilInteractive(gift);
  await expect(button(page, 'New game')).toBeEnabled();
  await gift.click();
  await expect(kind).toHaveText('Beaver’s Gift');
  await expect(points).toHaveValue(/^[-−]50$/);
});

test('a round without minus and a question from the bag are saved', async ({
  page,
}) => {
  await pasteBox(page).fill(packOf(FIRST));
  await button(page, 'Put it into the editor').click();
  const noMinus = page.getByRole('checkbox', { name: /^No Minus/ });
  await expect(noMinus).not.toBeChecked();
  await noMinus.click();
  await button(page, 'Beavers, 100').click();
  await page.getByRole('combobox', { name: 'Kind of question' }).click();
  await page.getByRole('option', { name: 'Beaver in a Bag' }).click();

  await saveNew(page);
  await page.reload();
  const cell = button(page, 'Beavers, 100, Beaver in a Bag');
  await untilInteractive(cell);
  await expect(noMinus).toBeChecked();
  await expect(button(page, 'New game')).toBeEnabled();
});

test('random surprises fit the round, and a late swap only warns', async ({
  page,
}) => {
  await pasteBox(page).fill(packOf(FIRST));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Beavers, 100').click();
  const warning = page.getByText(/in the last round it may decide the game/);
  await expect(warning).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Kind of question' }).click();
  await page.getByRole('option', { name: 'Beaver Swap' }).click();
  await expect(warning).toBeVisible();

  const surprises = page.getByLabel(/^Random Surprises/);
  const tooMany = page.getByText(/surprises.*at most|at most.*surprises/i);
  await surprises.fill('99');
  await expect(tooMany.first()).toBeVisible();
  await surprises.fill('');
  await expect(tooMany).toHaveCount(0);

  await saveNew(page);
  await page.reload();
  await untilInteractive(button(page, 'Beavers, 100, Beaver Swap'));
  await expect(warning).toBeVisible();
  await expect(button(page, 'New game')).toBeEnabled();
});

const MELODY = 'e2e/fixtures/melody.mp3';
/** The server asks storage about the file, and a dev server compiles first. */
const SLOW = { timeout: 20_000 };

test('a sound is uploaded, trimmed, saved, previewed and deleted', async ({
  page,
}) => {
  await pasteBox(page).fill(packOf(FIRST, SECOND));
  await button(page, 'Put it into the editor').click();
  await button(page, 'Beavers, 100').click();
  await expect(page.getByText(/picture: Save the pack first/)).toBeVisible();
  await saveNew(page);

  const cell = button(page, 'Beavers, 100');
  await untilInteractive(cell);
  await cell.click();
  const add = page.getByLabel('Add a sound, video or picture');
  await add.setInputFiles({
    name: 'film.mov',
    mimeType: 'video/quicktime',
    buffer: Buffer.from('\0\0\0\x20ftypqt  '),
  });
  await expect(page.getByText(/convert an iPhone MOV to MP4/)).toBeVisible();
  await add.setInputFiles(MELODY);

  const sound = page.getByRole('region', { name: 'Sound for the question' });
  await expect(sound.getByText('melody.mp3 · 0.1 MB')).toBeVisible(SLOW);
  const start = sound.getByLabel('Start', { exact: true });
  const end = sound.getByLabel('End', { exact: true });
  await start.fill('1.5');
  await end.fill('2,5');
  await end.blur();
  await expect(end).toHaveValue('2.5');
  await expect(sound.getByText('0:01–0:02')).toBeVisible();
  // What does not fit is put right
  await end.fill('1');
  await end.blur();
  await expect(end).toHaveValue('2.5');

  await save(page).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  const marked = button(page, 'Beavers, 100, sound');
  await untilInteractive(marked);
  await expect(button(page, 'New game')).toBeEnabled();
  await marked.click();
  await expect(start).toHaveValue('1.5');

  // It starts by itself, and stops at the end of the chosen part
  await button(page, 'Show as on the TV').click();
  const preview = page.getByRole('dialog');
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Play' })).toBeVisible();
  const stoppedAt = await preview
    .locator('audio')
    .evaluate((audio: HTMLAudioElement) => audio.currentTime);
  expect(stoppedAt).toBeGreaterThanOrEqual(2.5);
  expect(stoppedAt).toBeLessThan(2.7);
  await preview.getByRole('button', { name: 'Close' }).click();

  await page.getByText('Clips of this pack: 1').click();
  const list = page.locator('details', { hasText: 'Clips of this pack' });
  await expect(
    list.getByRole('button', { name: 'Beavers, 100' })
  ).toBeVisible();
  await sound.getByRole('button', { name: 'Take off' }).click();
  await expect(list.getByText('Save the pack first')).toBeVisible();
  await save(page).click();
  await list
    .getByRole('button', { name: 'Delete the file: melody.mp3' })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page.getByText('Clips of this pack: 0')).toBeVisible(SLOW);
  await page.reload();
  await expect(page.getByText('Clips of this pack: 0')).toBeVisible();
});

test('an upload goes on in another cell, can be cancelled, and is not lost', async ({
  page,
}) => {
  await pasteBox(page).fill(packOf(FIRST, SECOND));
  await button(page, 'Put it into the editor').click();
  await saveNew(page);
  const cell = button(page, 'Beavers, 100');
  await untilInteractive(cell);
  await cell.click();

  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(/\/storage\/v1\/object\/upload\/sign\//, async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  const add = page.getByLabel('Add a sound, video or picture');
  await add.setInputFiles(MELODY);
  await expect(page.getByText(/Uploading melody.mp3/)).toBeVisible();
  await expect(button(page, 'Delete the pack')).toBeDisabled();
  await button(page, 'Cancel').click();
  await expect(page.getByText(/Uploading|Cancelling/)).toBeHidden(SLOW);

  await add.setInputFiles(MELODY);
  await expect(page.getByText(/Uploading melody.mp3/)).toBeVisible();
  await button(page, 'Beavers, 200').click();
  await expect(page.getByText(/Uploading melody.mp3/)).toBeVisible();
  letGo();
  await expect(
    page.getByText('Uploaded: melody.mp3. It is in the list of clips')
  ).toBeVisible(SLOW);
  await expect(button(page, 'Beavers, 200')).toBeVisible();

  await button(page, 'Add a clip to the answer').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /melody.mp3/ })
    .click();
  await expect(
    page.getByRole('region', { name: 'Sound for the answer' })
  ).toBeVisible();
});

test('an upload for a deleted question does not land in the next one', async ({
  page,
}) => {
  await pasteBox(page).fill(packOf(FIRST, SECOND));
  await button(page, 'Put it into the editor').click();
  await saveNew(page);
  const cell = button(page, 'Beavers, 100');
  await untilInteractive(cell);
  await cell.click();
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(/\/storage\/v1\/object\/upload\/sign\//, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByLabel('Add a sound, video or picture').setInputFiles(MELODY);
  await expect(page.getByText(/Uploading melody.mp3/)).toBeVisible();

  await button(page, 'Delete the question').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  // Now it has the place of the deleted one
  await button(page, 'Beavers, 200').click();
  letGo();
  await expect(
    page.getByText('Uploaded: melody.mp3. It is in the list of clips')
  ).toBeVisible(SLOW);
  await expect(button(page, 'Beavers, 200')).toBeVisible();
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
