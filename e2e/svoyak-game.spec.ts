import {
  expect as baseExpect,
  test,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';

/**
 * A whole game on five screens: the TV, the remote and three phones. Needs the
 * test host's user id in SVOYAK_HOST_IDS; see README.md. The game stays in the
 * dev database: this mode has no way to delete one.
 */

/** A dev server compiles each page on its first visit. */
const expect = baseExpect.configure({ timeout: 15_000 });

const PACK = {
  title: 'E2E game',
  rounds: [
    {
      name: 'Round 1',
      themes: [
        {
          name: 'Beavers',
          cells: [
            { price: 100, question: 'What do beavers build?', answer: 'Dams' },
            {
              price: 200,
              question: 'What is their home called?',
              answer: 'A lodge',
            },
          ],
        },
      ],
    },
  ],
};

type Recorded = Window & { played: string[] };

/**
 * Notes what the TV animates, by `data-m`, and each tone it starts. An
 * animation is over too soon to be looked at, and nobody listens here.
 */
const recordShow = (page: Page) =>
  page.addInitScript(() => {
    const played: string[] = [];
    (window as unknown as Recorded).played = played;
    const { animate } = Element.prototype;
    Element.prototype.animate = function (...args) {
      played.push((this as HTMLElement).dataset.m ?? 'other');
      return animate.apply(this, args);
    };
    const { start } = AudioScheduledSourceNode.prototype;
    AudioScheduledSourceNode.prototype.start = function (...args) {
      if (this instanceof OscillatorNode)
        played.push(`tone ${this.frequency.value}`);
      return start.apply(this, args);
    };
  });

/** Waits until the TV has played all of `parts`, then forgets them. */
const expectPlayed = async (tv: Page, ...parts: string[]) => {
  await expect
    .poll(() => tv.evaluate(() => (window as unknown as Recorded).played))
    .toEqual(expect.arrayContaining(parts));
  await tv.evaluate(() => {
    (window as unknown as Recorded).played.length = 0;
  });
};

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
/** The phone's whole area below the header. */
const area = (phone: Page) => phone.locator('main > button');
const roundKey = (phone: Page) => phone.locator('[data-m="buzzer"]');
const slide = (tv: Page, name: string) => tv.locator(`[data-m="${name}"]`);
const scoreOn = (screen: Locator, name: string) =>
  screen
    .locator('[data-seat]')
    .filter({ hasText: name })
    .locator('[data-m="score"]');
const colorOf = (element: Locator) =>
  element.evaluate((node) => getComputedStyle(node).backgroundColor);

/**
 * A server-rendered element looks ready before React listens to it, and what is
 * typed or clicked until then is lost. React marks the element when it is.
 */
const untilInteractive = (element: Locator) =>
  expect
    .poll(() =>
      element.evaluate((node) =>
        Object.keys(node).some((key) => key.startsWith('__reactProps'))
      )
    )
    .toBe(true);

const openPhone = async (
  browser: Browser,
  code: string,
  name: string,
  locale: 'en-US' | 'ru-RU'
): Promise<Page> => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    locale,
  });
  const phone = await context.newPage();
  const isRussian = locale === 'ru-RU';
  await phone.goto(`/svoyak?code=${code}`);
  const nameBox = phone.getByLabel(isRussian ? 'Твоё имя' : 'Your name');
  await untilInteractive(nameBox);
  await nameBox.fill(name);
  await button(phone, isRussian ? 'Войти' : 'Join').click();
  await phone.waitForURL(/\/svoyak\/[\w-]+$/);
  await expect(area(phone)).toContainText(
    isRussian ? 'Проверь кнопку' : 'Test your button'
  );
  return phone;
};

let packId: string | undefined;

test.afterEach(async ({ page }) => {
  if (packId) await page.request.delete(`/api/svoyak/packs/${packId}`);
  packId = undefined;
});

test('a game from joining to the final table', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const savedPack = await remote.request.post('/api/svoyak/packs', {
    data: { json: JSON.stringify(PACK) },
  });
  expect(savedPack.status(), await savedPack.text()).toBe(200);
  packId = ((await savedPack.json()) as { packId: string }).packId;
  const created = await remote.request.post('/api/svoyak/games', {
    data: { packId, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  const tv = await context.newPage();
  await recordShow(tv);
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await untilInteractive(button(tv, 'Start the show'));
  await button(tv, 'Start the show').click();
  await expect(tv.getByText('Waiting for players')).toBeVisible();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);

  // Joining, one after another: the order decides the colours
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  const bob = await openPhone(browser, code, 'Bob', 'en-US');
  const cat = await openPhone(browser, code, 'Cat', 'ru-RU');
  const phones = { Ann: ann, Bob: bob, Cat: cat };

  const colors: Record<string, string> = {};
  for (const [name, phone] of Object.entries(phones)) {
    const chip = tv.locator('[data-seat]').filter({ hasText: name });
    await expect(chip).toBeVisible();
    colors[name] = await colorOf(chip);
    await expect(roundKey(phone)).toHaveCSS('background-color', colors[name]);
    await area(phone).click();
    await expect(chip).toContainText('button works');
  }
  expect(new Set(Object.values(colors)).size).toBe(3);
  await expect(area(ann)).toContainText('It works');
  await expect(area(cat)).toContainText('Работает');

  // The warm-up, where all three press at once and anyone may be first
  await button(remote, 'Warm-up question').click();
  await expect(slide(tv, 'question')).toContainText(
    'Which animal builds dams across rivers?'
  );
  await button(remote, 'Open buzzer').click();
  for (const phone of Object.values(phones))
    await expect(roundKey(phone)).toBeVisible();
  await Promise.all(
    Object.values(phones).map((phone) =>
      area(phone).dispatchEvent('pointerdown')
    )
  );
  const first = await tv.getByTestId('svoyak-winner').innerText();
  expect(Object.keys(phones)).toContain(first);
  await expect(
    remote.getByText(`${first} answers`, { exact: true })
  ).toBeVisible();
  for (const [name, phone] of Object.entries(phones)) {
    const said =
      name === 'Cat' ? `Быстрее всех: ${first}` : `${first} was first`;
    await expect(area(phone)).toContainText(
      name !== first ? said : name === 'Cat' ? 'Отвечай вслух' : 'Answer aloud'
    );
  }
  await button(remote, 'Correct').click();
  // Else the lobby comes back by itself after 5 s
  await button(remote, 'Stay').click();
  await expect(slide(tv, 'answer-slide')).toContainText('The beaver');
  await button(remote, 'Back to the lobby').click();

  // The start: Ann chooses
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await tv.evaluate(() => {
    (window as unknown as Recorded).played.length = 0;
  });
  await button(remote, 'Start the game').click();
  await expect(tv.getByText('Ann chooses')).toBeVisible();
  await expect(tv.locator('[data-cell="0.0"]')).toHaveText('100');
  await expectPlayed(tv, 'key', 'rank');
  await expect(area(ann)).toContainText('Your turn');
  await expect(area(bob)).toContainText('Ann chooses');
  await expect(area(cat)).toContainText('Выбирает Ann');

  // The question, and an early press that blocks the button for a while
  await button(remote, 'Beavers, 100').click();
  await expect(slide(tv, 'question')).toContainText('What do beavers build?');
  await expectPlayed(tv, 'key', 'question');
  await expect(roundKey(bob)).toHaveCount(0);
  await expect(area(cat)).toContainText('Жми, когда кнопка загорится');
  await area(cat).click();
  await expect(area(cat)).toContainText('Слишком рано');

  // Bob is first: his colour on the TV and on his phone
  await button(remote, 'Open buzzer').click();
  await expect(tv.getByRole('status')).toHaveText('Press!');
  await expectPlayed(tv, 'strip', 'tone 880');
  await expect(roundKey(bob)).toHaveText('Press');
  await area(bob).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Bob');
  await expect(slide(tv, 'press')).toHaveCSS('background-color', colors.Bob);
  await expectPlayed(tv, 'press', 'name', 'tone 990');
  await expect(area(bob)).toContainText('Answer aloud');
  await expect(area(bob)).toContainText('for 100');
  await expect(bob.locator('main')).toHaveCSS('background-color', colors.Bob);
  await expect(area(ann)).toContainText('Bob was first');

  // Wrong: he loses the points, and the others may press again
  await button(remote, 'Wrong').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveCount(0);
  await expect(scoreOn(slide(tv, 'question'), 'Bob')).toHaveText('−100');
  await expectPlayed(tv, 'name', 'drain', 'tone 165');
  await expect(area(bob)).toContainText('Wrong');
  await expect(area(bob)).toContainText('−100. Now the others may press');
  await expect(roundKey(bob)).toHaveCount(0);
  await expect(roundKey(ann)).toHaveText('Press');

  // Correct: Cat's colour stays under the answer, and Cat chooses next
  await expect(roundKey(cat)).toHaveText('Жми');
  await area(cat).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Cat');
  await expect(area(cat)).toContainText('за 100');
  await expectPlayed(tv, 'press', 'tone 990');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(area(cat)).toContainText('Верно');
  await expect(area(cat)).toContainText('+100');
  await expect(area(ann)).toContainText('The answer is on the TV');
  const answer = slide(tv, 'answer-slide');
  await expect(answer).toContainText('Dams');
  await expect(answer).toContainText('Cat +100');
  await expect(answer).toHaveCSS('background-color', colors.Cat);
  await expect(scoreOn(answer, 'Cat')).toHaveText('100');
  await expectPlayed(tv, 'answer', 'other', 'tone 1047');
  await button(remote, 'Back to the board').click();
  await expect(tv.getByText('Cat chooses')).toBeVisible();
  await expect(tv.locator('[data-cell="0.0"]')).toHaveText('');
  await expect(area(cat)).toContainText('Твой ход');

  // Nobody knows the last one, so the round ends after it
  await button(remote, 'Beavers, 200').click();
  await expect(slide(tv, 'question')).toContainText(
    'What is their home called?'
  );
  await button(remote, 'Nobody knows').click();
  await expect(answer).toContainText('A lodge');
  await expect(answer).toHaveCSS(
    'background-color',
    await colorOf(tv.locator('main'))
  );
  await button(remote, 'Back to the board').click();

  await expect(
    tv.getByRole('heading', { name: 'The round is over' })
  ).toBeVisible();
  await expect(slide(tv, 'row')).toHaveText(['1Cat100', '2Ann0', '3Bob−100']);
  await expectPlayed(tv, 'row', 'tone 523');
  await expect(area(cat)).toContainText('1-е место');
  await expect(area(ann)).toContainText('Place 2');
  await expect(area(bob)).toContainText('Place 3');
  await expect(area(bob)).toContainText('The round is over');

  await button(remote, 'Finish the game').click();
  await remote
    .getByRole('dialog')
    .getByRole('button', { name: 'Finish the game' })
    .click();
  await expect(tv.getByRole('heading', { name: 'Final table' })).toBeVisible();
  await expect(slide(tv, 'podium')).toHaveText([
    'Cat1001',
    'Ann02',
    'Bob−1003',
  ]);
  await expect(slide(tv, 'podium').first()).toHaveCSS(
    'background-color',
    colors.Cat
  );
  await expectPlayed(tv, 'podium', 'other', 'tone 1047');
  await expect(area(ann)).toContainText('The game is over');

  for (const phone of Object.values(phones)) await phone.context().close();
});
