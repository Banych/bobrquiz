import { readFileSync } from 'node:fs';
import {
  expect as baseExpect,
  test,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import { untilInteractive } from './support/until-interactive';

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

test('a double price, a thief and a gift, with their surprises', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const cells = [
    { price: 100, type: 'double', question: 'Question 1', answer: 'Answer 1' },
    { price: 200, type: 'thief', question: 'Question 2', answer: 'Answer 2' },
    { price: 300, type: 'bonus', question: 'Sing a song', points: -50 },
  ];
  const rounds = [{ name: 'Round 1', themes: [{ name: 'Beavers', cells }] }];
  const { request } = remote;
  const saved = await request.post('/api/svoyak/packs', {
    data: { json: JSON.stringify({ title: 'E2E special', rounds }) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  packId = ((await saved.json()) as { packId: string }).packId;
  const created = await request.post('/api/svoyak/games', {
    data: { packId, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  const tv = await context.newPage();
  await recordShow(tv);
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await untilInteractive(button(tv, 'Start the show'));
  await button(tv, 'Start the show').click();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  const bob = await openPhone(browser, code, 'Bob', 'en-US');
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await button(remote, 'Start the game').click();
  await expect(tv.getByText('Ann chooses')).toBeVisible();
  await expectPlayed(tv, 'key');

  const special = slide(tv, 'special');
  const question = slide(tv, 'question');
  const answer = slide(tv, 'answer-slide');
  const answers = async (phone: Page, name: string, verdict: string) => {
    await expect(roundKey(phone)).toHaveText('Press');
    await area(phone).click();
    await expect(tv.getByTestId('svoyak-winner')).toHaveText(name);
    await button(remote, verdict).click();
  };

  // Double: the surprise comes alone, and a touch during it blocks nobody
  await button(remote, 'Beavers, 100').click();
  await expect(special).toContainText('Right and wrong both count double');
  await expect(question).toHaveCount(0);
  await expectPlayed(tv, 'special', 'special-name', 'tone 554');
  await expect(area(bob)).toContainText('Double');
  await area(bob).dispatchEvent('pointerdown');
  await expect(button(remote, 'Open buzzer')).toHaveCount(0);
  await button(remote, 'Show question').click();
  await expect(question).toContainText('Question 1');
  await expect(question).toContainText('Beavers · 200 · Double');
  await expect(area(bob)).toContainText('Press when the button lights up');
  await button(remote, 'Open buzzer').click();
  await answers(bob, 'Bob', 'Wrong');
  await expect(scoreOn(question, 'Bob')).toHaveText('−200');
  await answers(ann, 'Ann', 'Correct');
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Ann +200');
  await button(remote, 'Back to the board').click();

  // The thief: wrong costs the price only, right robs the leader; both undone
  await button(remote, 'Beavers, 200').click();
  await expect(special).toContainText('Beaver Thief');
  await button(remote, 'Show question').click();
  await button(remote, 'Open buzzer').click();
  await answers(bob, 'Bob', 'Wrong');
  await expect(scoreOn(question, 'Bob')).toHaveText('−400');
  await expect(scoreOn(question, 'Ann')).toHaveText('200');
  await button(remote, 'Undo').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Bob');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob +200 · Ann −200');
  await expect(scoreOn(answer, 'Bob')).toHaveText('0');
  await expect(scoreOn(answer, 'Ann')).toHaveText('0');
  await expect(area(ann)).toContainText('The beaver robbed you');
  await expect(area(bob)).toContainText('+200');
  await button(remote, 'Undo').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Bob');
  await expect(scoreOn(slide(tv, 'press'), 'Ann')).toHaveText('200');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob +200 · Ann −200');
  await button(remote, 'Back to the board').click();
  await expect(tv.getByText('Bob chooses')).toBeVisible();

  // The gift: no buzzer; Undo takes back the question, then the points
  await button(remote, 'Beavers, 300').click();
  await expect(special).toContainText('Beaver’s Gift');
  await button(remote, 'Show question').click();
  await expect(question).toContainText('Sing a song');
  await button(remote, 'Undo').click();
  await expect(special).toContainText('Beaver’s Gift');
  await button(remote, 'Show question').click();
  await expect(area(bob)).toContainText('A gift for you');
  await expect(area(ann)).toContainText('For Bob');
  await expect(remote.getByText('Bob −50')).toBeVisible();
  await expect(button(remote, 'Open buzzer')).toHaveCount(0);
  await button(remote, 'Give points').click();
  await expect(slide(tv, 'answer')).toHaveText('Bob −50');
  await expect(scoreOn(answer, 'Bob')).toHaveText('−50');
  await expect(area(bob)).toContainText('−50');
  await button(remote, 'Undo').click();
  await expect(scoreOn(question, 'Bob')).toHaveText('0');
  await button(remote, 'No points').click();
  await expect(slide(tv, 'answer')).toHaveText('No points');
  await button(remote, 'Back to the board').click();
  await expect(
    tv.getByRole('heading', { name: 'The round is over' })
  ).toBeVisible();

  for (const phone of [ann, bob]) await phone.context().close();
});

test('a question from the bag, a leaking price and a round without minus', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const ask = (price: number, type?: string) => ({
    price,
    type,
    question: `Question for ${price}`,
    answer: `Answer for ${price}`,
  });
  const roundOf = (name: string, theme: string, ...cells: object[]) => ({
    name,
    themes: [{ name: theme, cells }],
  });
  const rounds = [
    roundOf('Round 1', 'Beavers', ask(100, 'cat'), ask(500, 'melt')),
    {
      ...roundOf('Round 2', 'Lakes', ask(200), ask(300, 'cat')),
      noMinus: true,
    },
  ];
  const { request } = remote;
  const saved = await request.post('/api/svoyak/packs', {
    data: { json: JSON.stringify({ title: 'E2E bag', rounds }) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  packId = ((await saved.json()) as { packId: string }).packId;
  const created = await request.post('/api/svoyak/games', {
    data: { packId, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  const tv = await context.newPage();
  await recordShow(tv);
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await untilInteractive(button(tv, 'Start the show'));
  await button(tv, 'Start the show').click();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  const bob = await openPhone(browser, code, 'Bob', 'en-US');
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await button(remote, 'Start the game').click();
  await expect(tv.getByText('Ann chooses')).toBeVisible();

  const special = slide(tv, 'special');
  const question = slide(tv, 'question');
  const answer = slide(tv, 'answer-slide');
  const answerer = tv.getByTestId('svoyak-answerer');

  // The bag: never for the one who chose; the host raises the price first
  await button(remote, 'Beavers, 100').click();
  await expect(special).toContainText('Beaver in a Bag');
  await expect(area(ann)).toContainText('Say who gets the question');
  await expect(button(remote, 'Show question')).toHaveCount(0);
  await expect(button(remote, 'Bob')).toBeEnabled();
  await expect(button(remote, 'Ann')).toHaveCount(0);
  await button(remote, 'Raise the price').click();
  await button(remote, 'Bob').click();
  await expect(question).toContainText('Beavers · 200 · Beaver in a Bag');
  await expect(answerer).toHaveText('Bob answers');
  await expect(area(bob)).toContainText('for 200');
  await expect(area(ann)).toContainText('Bob answers');
  await expect(button(remote, 'Open buzzer')).toHaveCount(0);

  // Wrong, undone to the judging, then undone to the bag, then right
  await button(remote, 'Wrong').click();
  await expect(answer).toContainText('Answer for 100');
  await expect(scoreOn(answer, 'Bob')).toHaveText('−200');
  await expect(area(bob)).toContainText('−200');
  await button(remote, 'Undo').click();
  await expect(answerer).toHaveText('Bob answers');
  await expect(scoreOn(question, 'Bob')).toHaveText('0');
  await button(remote, 'Undo').click();
  await expect(special).toContainText('Beaver in a Bag');
  await button(remote, 'Bob').click();
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob +100');
  await button(remote, 'Back to the board').click();
  await expect(tv.getByText('Bob chooses')).toBeVisible();

  // The dam: 5 s take a fifth, and it goes on after a wrong answer
  const melting = tv.getByTestId('svoyak-melting');
  await button(remote, 'Beavers, 500').click();
  await expect(special).toContainText('Leaky Dam');
  await button(remote, 'Show question').click();
  await button(remote, 'Open buzzer').click();
  await expect(melting).toHaveText('500');
  await expect(melting).toHaveText('400');
  // A phone may have seen the opening a little later than the TV
  await tv.waitForTimeout(1500);
  await area(ann).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await expect(area(ann)).toContainText('for 400');
  await button(remote, 'Wrong').click();
  await expect(scoreOn(question, 'Ann')).toHaveText('−400');
  await expect(melting).toHaveText('400');
  await expect(melting).toHaveText('300');
  await tv.waitForTimeout(1500);
  await area(bob).click();
  await expect(area(bob)).toContainText('for 300');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob +300');
  await button(remote, 'Undo').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Bob');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(scoreOn(answer, 'Bob')).toHaveText('400');
  await button(remote, 'Back to the board').click();

  // A round without minus: its rule first, then wrong answers for nothing
  await expect(
    tv.getByRole('heading', { name: 'The round is over' })
  ).toBeVisible();
  await tv.evaluate(() => {
    (window as unknown as Recorded).played.length = 0;
  });
  await button(remote, 'Next round').click();
  await expect(slide(tv, 'rules')).toContainText(
    'A wrong answer costs nothing'
  );
  await expectPlayed(tv, 'rules', 'key');
  await expect(tv.getByText('Round 2 of 2 · No Minus').first()).toBeVisible();
  await button(remote, 'Lakes, 200').click();
  await button(remote, 'Open buzzer').click();
  await expect(roundKey(ann)).toHaveText('Press');
  await area(ann).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await button(remote, 'Wrong').click();
  await expect(area(ann)).toContainText('No Minus. Now the others may press');
  await expect(scoreOn(question, 'Ann')).toHaveText('−400');
  await button(remote, 'Undo').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(scoreOn(answer, 'Ann')).toHaveText('−200');
  await button(remote, 'Back to the board').click();
  await button(remote, 'Lakes, 300').click();
  await expect(special).toContainText('A wrong answer costs nothing');
  await button(remote, 'Bob').click();
  await button(remote, 'Wrong').click();
  await expect(area(bob)).toContainText('Wrong');
  await expect(scoreOn(answer, 'Bob')).toHaveText('400');

  for (const phone of [ann, bob]) await phone.context().close();
});

test('a swap, a turned score and random surprises', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const ask = (price: number, type?: string) => ({
    price,
    type,
    question: `Question for ${price}`,
    answer: `Answer for ${price}`,
  });
  const beavers = [ask(100, 'swap'), ask(200, 'flip'), ask(500)];
  const rounds = [
    { name: 'Round 1', themes: [{ name: 'Beavers', cells: beavers }] },
    {
      name: 'Round 2',
      surprises: 2,
      themes: [{ name: 'Lakes', cells: [ask(200), ask(300)] }],
    },
  ];
  const { request } = remote;
  const saved = await request.post('/api/svoyak/packs', {
    data: { json: JSON.stringify({ title: 'E2E swap', rounds }) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  packId = ((await saved.json()) as { packId: string }).packId;
  const created = await request.post('/api/svoyak/games', {
    data: { packId, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  const tv = await context.newPage();
  await recordShow(tv);
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await untilInteractive(button(tv, 'Start the show'));
  await button(tv, 'Start the show').click();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  const bob = await openPhone(browser, code, 'Bob', 'ru-RU');
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await button(remote, 'Start the game').click();
  await expect(tv.getByText('Ann chooses')).toBeVisible();

  const special = slide(tv, 'special');
  const question = slide(tv, 'question');
  const answer = slide(tv, 'answer-slide');
  const winner = tv.getByTestId('svoyak-winner');
  const press = async (phone: Page, name: string) => {
    await expect(roundKey(phone)).toHaveText(name === 'Bob' ? 'Жми' : 'Press');
    await area(phone).click();
    await expect(winner).toHaveText(name);
  };

  // A normal one first: a right answer there asks for nobody's name
  await button(remote, 'Beavers, 500').click();
  await button(remote, 'Open buzzer').click();
  await press(ann, 'Ann');
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(scoreOn(answer, 'Ann')).toHaveText('500');
  await button(remote, 'Back to the board').click();

  // The swap: wrong costs the price as usual
  await button(remote, 'Beavers, 100').click();
  await expect(special).toContainText('Beaver Swap');
  await button(remote, 'Show question').click();
  await button(remote, 'Open buzzer').click();
  await press(bob, 'Bob');
  await button(remote, 'Wrong').click();
  await expect(scoreOn(question, 'Bob')).toHaveText('−100');
  await button(remote, 'Undo').click();
  await expect(winner).toHaveText('Bob');
  // Right: the price, or the score of another; and the host may think again
  await button(remote, 'Correct').click();
  await expect(remote.getByText('Swap scores with whom?')).toBeVisible();
  await expect(button(remote, 'Bob 0')).toHaveCount(0);
  await button(remote, 'Cancel').click();
  await expect(button(remote, 'Wrong')).toBeVisible();
  await button(remote, 'Correct').click();
  await button(remote, 'Take the price').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob +100');
  await button(remote, 'Undo').click();
  await expect(winner).toHaveText('Bob');
  await button(remote, 'Correct').click();
  await button(remote, 'Ann 500').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob 0 → 500 · Ann 500 → 0');
  await expect(scoreOn(answer, 'Bob')).toHaveText('500');
  await expect(scoreOn(answer, 'Ann')).toHaveText('0');
  await expect(area(ann)).toContainText('500 → 0');
  await expect(area(bob)).toContainText('0 → 500');
  await button(remote, 'Undo').click();
  await expect(winner).toHaveText('Bob');
  await button(remote, 'Correct').click();
  await button(remote, 'Ann 500').click();
  await button(remote, 'Stay').click();
  await expect(scoreOn(answer, 'Bob')).toHaveText('500');
  await button(remote, 'Back to the board').click();
  await expect(tv.getByText('Bob chooses')).toBeVisible();

  // Upside down: Ann has nothing to turn over, so only Bob is offered
  await button(remote, 'Beavers, 200').click();
  await expect(special).toContainText('Upside Down');
  await button(remote, 'Show question').click();
  await button(remote, 'Open buzzer').click();
  await press(ann, 'Ann');
  await button(remote, 'Wrong').click();
  await expect(scoreOn(question, 'Ann')).toHaveText('−200');
  await button(remote, 'Undo').click();
  await expect(winner).toHaveText('Ann');
  await button(remote, 'Correct').click();
  await expect(remote.getByText('Whose score to turn over?')).toBeVisible();
  await expect(button(remote, 'Ann 0')).toHaveCount(0);
  await button(remote, 'Bob 500').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Bob 500 → −500');
  await expect(scoreOn(answer, 'Bob')).toHaveText('−500');
  await expect(area(bob)).toContainText('500 → −500');
  await expect(area(ann)).toContainText('Correct');
  await button(remote, 'Undo').click();
  await expect(winner).toHaveText('Ann');
  await button(remote, 'Correct').click();
  await button(remote, 'Bob 500').click();
  await button(remote, 'Stay').click();
  await expect(scoreOn(answer, 'Bob')).toHaveText('−500');
  await button(remote, 'Back to the board').click();

  // Random surprises: how many is told, and each cell is one
  await button(remote, 'Next round').click();
  await expect(slide(tv, 'rules')).toContainText(
    'Questions with a surprise: 2'
  );
  await expect(
    tv.getByText('Round 2 of 2 · Surprises: 2').first()
  ).toBeVisible();
  for (const price of [200, 300]) {
    const key = button(remote, `Lakes, ${price}`);
    await key.click();
    await expect(special).toContainText(
      /Beaver in a Bag|Double|Leaky Dam|Beaver Thief/
    );
    // The same one after an undo
    const kind = await special.innerText();
    await button(remote, 'Undo').click();
    await key.click();
    await expect(special).toBeVisible();
    expect(await special.innerText()).toBe(kind);
    await button(remote, 'Undo').click();
  }

  for (const phone of [ann, bob]) await phone.context().close();
});

/** Uploads a fixture as the pack editor does, and answers the clip's id. */
const addClip = async (
  { request }: Page,
  pack: string,
  name: string,
  contentType: string
): Promise<{ id: string; url: string }> => {
  const file = readFileSync(`e2e/fixtures/${name}`);
  const path = `/api/svoyak/packs/${pack}/clips`;
  const reserved = await request.post(path, {
    data: { name, bytes: file.length, contentType },
  });
  expect(reserved.status(), await reserved.text()).toBe(200);
  const { clipId, uploadUrl } = (await reserved.json()) as {
    clipId: string;
    uploadUrl: string;
  };
  const sent = await request.put(uploadUrl, {
    headers: { 'content-type': contentType },
    data: file,
  });
  expect(sent.ok(), await sent.text()).toBe(true);
  const ready = await request.post(`${path}/${clipId}/ready`, { data: {} });
  expect(ready.status(), await ready.text()).toBe(200);
  return (await ready.json()) as { id: string; url: string };
};

const soundOn = (tv: Page) =>
  tv
    .locator('[data-m="clip"] audio')
    .evaluate(({ paused, currentTime }: HTMLAudioElement) => ({
      paused,
      currentTime,
    }));
const expectSound = (tv: Page, state: 'playing' | 'paused') =>
  expect
    .poll(async () => (await soundOn(tv)).paused, { message: state })
    .toBe(state === 'paused');

test('answers with a video, a picture, a broken picture and a page', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';
  const links = [
    { url: VIDEO, from: 42, to: 55 },
    { url: 'https://pictures.example/dam.png' },
    { url: 'https://pictures.example/gone.png' },
    { url: 'https://pages.example/beavers' },
  ];
  const cells = links.map((answerLink, at) => ({
    price: (at + 1) * 100,
    question: `Question ${at + 1}`,
    answer: `Answer ${at + 1}`,
    answerLink,
  }));
  const rounds = [{ name: 'Round 1', themes: [{ name: 'Links', cells }] }];
  const { request } = remote;
  const saved = await request.post('/api/svoyak/packs', {
    data: { json: JSON.stringify({ title: 'E2E links', rounds }) },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  packId = ((await saved.json()) as { packId: string }).packId;
  const created = await request.post('/api/svoyak/games', {
    data: { packId, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  // No request leaves for another site
  const page = (body: string) => ({ contentType: 'text/html', body });
  await context.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill(page('<p>The player</p>'))
  );
  await context.route('https://pages.example/**', (route) =>
    route.fulfill(page('<p>All about beavers</p>'))
  );
  await context.route('https://pictures.example/**', (route) =>
    route.request().url().includes('gone')
      ? route.abort()
      : route.fulfill({ path: 'e2e/fixtures/picture.png' })
  );

  const tv = await context.newPage();
  const seen: string[] = [];
  tv.on('request', (sent) => seen.push(sent.url()));
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await untilInteractive(button(tv, 'Start the show'));
  await button(tv, 'Start the show').click();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  await expect(tv.locator('[data-seat]')).toContainText('Ann');
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await button(remote, 'Start the game').click();

  // The video comes with the answer, and the board does not by itself
  const link = slide(tv, 'link');
  const answer = slide(tv, 'answer-slide');
  await button(remote, 'Links, 100').click();
  await button(remote, 'Open buzzer').click();
  await expect(roundKey(ann)).toHaveText('Press');
  await area(ann).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await expect(link).toHaveCount(0);
  expect(seen.filter((url) => url.includes('youtube'))).toEqual([]);
  await button(remote, 'Correct').click();
  await expect(answer).toContainText('Answer 1');
  await expect(answer).toContainText('Ann +100');
  const player = link.locator('iframe');
  await expect(player).toHaveAttribute(
    'src',
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?.*start=42&end=55$/
  );
  await expect(player.contentFrame().getByText('The player')).toBeVisible();
  await expect(button(remote, 'Stay')).toHaveCount(0);
  await remote.waitForTimeout(6000);
  await expect(player).toBeInViewport({ ratio: 1 });

  // Undo hides the answer with its link
  await button(remote, 'Undo').click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await expect(link).toHaveCount(0);
  await button(remote, 'Correct').click();
  await expect(player).toBeVisible();
  await button(remote, 'Back to the board').click();
  await expect(player).toHaveCount(0);

  await button(remote, 'Links, 200').click();
  await button(remote, 'Nobody knows').click();
  const picture = link.getByRole('img', { name: 'Picture for the answer' });
  await expect(picture).toBeInViewport({ ratio: 1 });
  await expect(answer).toContainText('Answer 2');
  await button(remote, 'Back to the board').click();

  // A picture that does not load becomes a button
  await button(remote, 'Links, 300').click();
  await button(remote, 'Nobody knows').click();
  const open = link.getByRole('link', { name: 'Open the page' });
  await expect(open).toHaveAttribute('href', links[2].url);
  await expect(answer).toContainText('Answer 3');
  await button(remote, 'Back to the board').click();

  await button(remote, 'Links, 400').click();
  await button(remote, 'Nobody knows').click();
  await expect(open).toContainText('pages.example');
  const opened = context.waitForEvent('page');
  await open.click();
  const tab = await opened;
  await expect(tab.getByText('All about beavers')).toBeVisible();
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();
  await expect(answer).toContainText('Answer 4');

  await ann.context().close();
});

test('questions with a sound, a picture, a broken and a deleted clip', async ({
  browser,
  context,
  page: remote,
}) => {
  test.setTimeout(240_000);

  const packWith = (...clips: object[]) => {
    const cells = clips.map((clip, at) => ({
      price: (at + 1) * 100,
      question: `Question ${at + 1}`,
      answer: `Answer ${at + 1}`,
      ...clip,
    }));
    const rounds = [{ name: 'Round 1', themes: [{ name: 'Music', cells }] }];
    return { json: JSON.stringify({ title: 'E2E clips', rounds }) };
  };
  const { request } = remote;
  const saved = await request.post('/api/svoyak/packs', {
    data: packWith({}, {}, {}, {}),
  });
  expect(saved.status(), await saved.text()).toBe(200);
  const pack = ((await saved.json()) as { packId: string }).packId;
  packId = pack;
  const long = await addClip(remote, pack, 'melody-long.mp3', 'audio/mpeg');
  const short = await addClip(remote, pack, 'melody.mp3', 'audio/mpeg');
  const picture = await addClip(remote, pack, 'picture.png', 'image/png');
  const broken = await addClip(remote, pack, 'melody.mp3', 'audio/mpeg');
  const replaced = await request.put(`/api/svoyak/packs/${pack}`, {
    data: packWith(
      { clip: { id: long.id, from: 1 }, answerClip: { id: short.id } },
      { clip: { id: picture.id } },
      { clip: { id: broken.id } },
      { clip: { id: long.id } }
    ),
  });
  expect(replaced.status(), await replaced.text()).toBe(200);
  const created = await request.post('/api/svoyak/games', {
    data: { packId: pack, tvLanguage: 'en' },
  });
  expect(created.status(), await created.text()).toBe(200);
  const { gameId } = (await created.json()) as { gameId: string };

  const tv = await context.newPage();
  await recordShow(tv);
  await tv.route(broken.url, (route) => route.abort());
  const startShow = async () => {
    await untilInteractive(button(tv, 'Start the show'));
    await button(tv, 'Start the show').click();
  };
  await tv.goto(`/host/svoyak/${gameId}/tv`);
  await startShow();
  await expect(tv.getByText('Waiting for players')).toBeVisible();
  const code = await tv.getByRole('heading', { level: 1 }).innerText();
  await remote.goto(`/host/svoyak/${gameId}/remote`);
  const ann = await openPhone(browser, code, 'Ann', 'en-US');
  const bob = await openPhone(browser, code, 'Bob', 'en-US');
  await remote.getByRole('combobox', { name: 'Who chooses' }).click();
  await remote.getByRole('option', { name: 'Ann' }).click();
  await button(remote, 'Start the game').click();
  await expect(tv.getByText('Ann chooses')).toBeVisible();
  await expectPlayed(tv, 'key');

  // The sound starts by itself, from its own start, and opens the buzzer
  await button(remote, 'Music, 100').click();
  await expectSound(tv, 'playing');
  expect((await soundOn(tv)).currentTime).toBeGreaterThanOrEqual(1);
  await expect(tv.getByRole('status')).toHaveText('Press!');
  await expect(slide(tv, 'question')).toContainText('Question 1');

  // A press holds it, and it goes on from there after a wrong answer
  await expect(roundKey(bob)).toHaveText('Press');
  await area(bob).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Bob');
  await expectSound(tv, 'paused');
  const heldAt = (await soundOn(tv)).currentTime;
  await expect(button(remote, 'Pause')).toHaveCount(0);
  // The sound itself was the signal to press
  const heard = await tv.evaluate(() => (window as unknown as Recorded).played);
  expect(heard).toContain('tone 990');
  expect(heard).not.toContain('tone 880');
  await button(remote, 'Wrong').click();
  await expectSound(tv, 'playing');
  expect((await soundOn(tv)).currentTime).toBeGreaterThanOrEqual(heldAt);

  // The keys of the remote
  await button(remote, 'Pause').click();
  await expectSound(tv, 'paused');
  const pausedAt = (await soundOn(tv)).currentTime;
  await button(remote, 'Play').click();
  await expectSound(tv, 'playing');
  expect((await soundOn(tv)).currentTime).toBeGreaterThanOrEqual(pausedAt);
  await button(remote, 'From the start').click();
  await expect
    .poll(async () => (await soundOn(tv)).currentTime)
    .toBeLessThan(pausedAt);
  await expectSound(tv, 'playing');

  // A TV that was loaded again waits for the host
  await tv.reload();
  await startShow();
  await button(remote, 'Play').click();
  await expectSound(tv, 'playing');

  // The clip of the answer; the board does not come back by itself
  await expect(roundKey(ann)).toHaveText('Press');
  await area(ann).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await button(remote, 'Correct').click();
  const answer = slide(tv, 'answer-slide');
  await expect(answer).toContainText('Answer 1');
  await expect(answer).toContainText('Ann +100');
  await expectSound(tv, 'playing');
  await expect(button(remote, 'From the start')).toBeVisible();
  await expect(button(remote, 'Stay')).toHaveCount(0);
  await remote.waitForTimeout(6000);
  await expect(answer).toContainText('Answer 1');
  await button(remote, 'Back to the board').click();

  // A picture has no keys, waits for "Open buzzer", and stays for the answer
  await button(remote, 'Music, 200').click();
  const image = tv.getByRole('img', { name: 'Picture for the question' });
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(320);
  await expect(button(remote, 'From the start')).toHaveCount(0);
  await button(remote, 'Open buzzer').click();
  await expect(roundKey(ann)).toHaveText('Press');
  await area(ann).click();
  await expect(tv.getByTestId('svoyak-winner')).toHaveText('Ann');
  await expect(image).toBeInViewport();
  await button(remote, 'Correct').click();
  await button(remote, 'Stay').click();
  await expect(answer).toContainText('Answer 2');
  await expect(image).toHaveCount(0);
  await button(remote, 'Back to the board').click();

  // One that does not load: the question goes on
  await button(remote, 'Music, 300').click();
  await expect(tv.getByText('This clip cannot be played')).toBeVisible();
  await expect(slide(tv, 'question')).toContainText('Question 3');
  await button(remote, 'Open buzzer').click();
  await expect(roundKey(bob)).toHaveText('Press');
  await button(remote, 'Nobody knows').click();
  await button(remote, 'Back to the board').click();

  // The same without its file
  await request.delete(`/api/svoyak/packs/${pack}`);
  packId = undefined;
  await button(remote, 'Music, 400').click();
  await expect(tv.getByText('This clip cannot be played')).toBeVisible();
  await expect(remote.getByText('This clip cannot be played')).toBeVisible();
  await expect(slide(tv, 'question')).toContainText('Question 4');
  await button(remote, 'Open buzzer').click();
  await expect(roundKey(bob)).toHaveText('Press');

  for (const phone of [ann, bob]) await phone.context().close();
});
