import { describe, expect, it } from 'vitest';
import type {
  Language,
  PressResult,
  PublicView,
} from '@application/dtos/svoyak.dto';
import { idleClock, type BuzzerClock } from '@lib/svoyak-buzzer-clock';
import { phoneMessage } from '@lib/svoyak-phone-message';
import { makeQuestionView, makeView } from './svoyak-fixtures';

const pressed: BuzzerClock = {
  ...idleClock,
  openingId: 'o1',
  pressedOpening: 'o1',
};
const open = { openingId: 'o1', mayPress: ['misha', 'lena'] };
const lenaWon = {
  openingId: 'o1',
  winner: { seatId: 'lena', reactionMs: 300 },
};
const mishaWon = {
  openingId: 'o1',
  winner: { seatId: 'misha', reactionMs: 300 },
};
const lost: PressResult = {
  result: 'lost',
  winnerName: 'Лена',
  behindMs: 120,
};

type Input = {
  view: PublicView;
  clock?: BuzzerClock;
  now?: number;
  result?: PressResult;
};
type Case = Input & {
  name: string;
  en: [string, string];
  ru: [string, string];
  canTouch: boolean;
};

const message = (
  { view, clock = idleClock, now = 0, result }: Input,
  language: Language = 'en'
) =>
  phoneMessage({
    view,
    seatId: 'misha',
    clock,
    now,
    result: result ?? null,
    language,
  });

const lateEn = 'Your press arrived too late';
const lateRu = 'Нажатие пришло слишком поздно';

const cases: Case[] = [
  {
    name: 'the button test',
    view: makeView({ phase: 'lobby' }),
    en: ['Test your button', 'Press it once'],
    ru: ['Проверь кнопку', 'Нажми один раз'],
    canTouch: true,
  },
  {
    name: 'a button that was tested',
    view: makeView({ phase: 'lobby' }),
    result: { result: 'tested' },
    en: ['It works', 'The game starts soon'],
    ru: ['Работает', 'Игра скоро начнётся'],
    canTouch: false,
  },
  {
    name: 'an open buzzer',
    view: makeQuestionView(open),
    en: ['Press', ''],
    ru: ['Жми', ''],
    canTouch: true,
  },
  {
    name: 'a question before the buzzer opens',
    view: makeQuestionView(),
    en: ['Wait', 'Press when the button lights up'],
    ru: ['Ждём', 'Жми, когда кнопка загорится'],
    canTouch: true,
  },
  {
    name: 'an early touch',
    view: makeQuestionView(),
    clock: { ...idleClock, blockedUntil: 3000 },
    now: 1000,
    en: ['Too early', 'Blocked for 2 seconds'],
    ru: ['Слишком рано', 'Кнопка не работает 2 секунды'],
    canTouch: true,
  },
  {
    name: 'an opening during the block',
    view: makeQuestionView(open),
    clock: { ...idleClock, openingId: 'o1', blockedUntil: 3000 },
    now: 2999,
    en: ['Too early', 'Blocked for 2 seconds'],
    ru: ['Слишком рано', 'Кнопка не работает 2 секунды'],
    canTouch: true,
  },
  {
    name: 'an opening after the block',
    view: makeQuestionView(open),
    clock: { ...idleClock, openingId: 'o1', blockedUntil: 3000 },
    now: 3000,
    en: ['Press', ''],
    ru: ['Жми', ''],
    canTouch: true,
  },
  {
    name: 'a press that waits for the others',
    view: makeQuestionView(open),
    clock: pressed,
    en: ['Pressed', 'Finding out who was first'],
    ru: ['Есть', 'Смотрим, кто был первым'],
    canTouch: false,
  },
  {
    name: 'the winner',
    view: makeQuestionView(mishaWon),
    clock: pressed,
    en: ['Answer aloud', 'for 200'],
    ru: ['Отвечай вслух', 'за 200'],
    canTouch: false,
  },
  {
    name: 'the winner, before the new state arrives',
    view: makeQuestionView(open),
    clock: pressed,
    result: { result: 'won' },
    en: ['Answer aloud', 'for 200'],
    ru: ['Отвечай вслух', 'за 200'],
    canTouch: false,
  },
  {
    name: 'the winner of the warm-up',
    view: makeQuestionView({
      ...mishaWon,
      theme: null,
      price: 0,
      warmUp: true,
    }),
    clock: pressed,
    en: ['Answer aloud', 'Warm-up, no points'],
    ru: ['Отвечай вслух', 'Разминка, без очков'],
    canTouch: false,
  },
  {
    name: 'the last winner before the buzzer opens',
    view: makeQuestionView({ slowed: 'misha' }),
    en: ['Wait', 'Press when the button lights up. You start 0.2 s later'],
    ru: ['Ждём', 'Жми, когда кнопка загорится. Ты стартуешь на 0,2 с позже'],
    canTouch: true,
  },
  {
    name: 'the last winner at an open buzzer',
    view: makeQuestionView({ ...open, slowed: 'misha' }),
    en: ['Press', 'You start 0.2 s later'],
    ru: ['Жми', 'Ты стартуешь на 0,2 с позже'],
    canTouch: true,
  },
  {
    name: 'an open buzzer when somebody else won last',
    view: makeQuestionView({ ...open, slowed: 'lena' }),
    en: ['Press', ''],
    ru: ['Жми', ''],
    canTouch: true,
  },
  {
    name: 'a loser',
    view: makeQuestionView(lenaWon),
    clock: pressed,
    result: lost,
    en: ['Лена was first', '0.12 s faster than you'],
    ru: ['Быстрее всех: Лена', 'на 0,12 с быстрее тебя'],
    canTouch: false,
  },
  {
    name: 'a loser, before the new state arrives',
    view: makeQuestionView(open),
    clock: pressed,
    result: lost,
    en: ['Лена was first', '0.12 s faster than you'],
    ru: ['Быстрее всех: Лена', 'на 0,12 с быстрее тебя'],
    canTouch: false,
  },
  {
    name: 'a press that arrived too late',
    view: makeQuestionView(lenaWon),
    clock: pressed,
    result: { result: 'late' },
    en: ['Лена was first', lateEn],
    ru: ['Быстрее всех: Лена', lateRu],
    canTouch: false,
  },
  {
    name: 'a late press, before the new state arrives',
    view: makeQuestionView(open),
    clock: pressed,
    result: { result: 'late' },
    en: ['Wait', lateEn],
    ru: ['Ждём', lateRu],
    canTouch: false,
  },
  {
    name: 'somebody who did not press',
    view: makeQuestionView(lenaWon),
    en: ['Лена was first', ''],
    ru: ['Быстрее всех: Лена', ''],
    canTouch: false,
  },
  {
    name: 'a seat that answered this question wrongly',
    view: makeQuestionView({ openingId: 'o2', mayPress: ['lena'] }),
    clock: pressed,
    en: ['You already answered', 'Now the others may press'],
    ru: ['Ответ уже был', 'Теперь жмут остальные'],
    canTouch: false,
  },
  {
    name: 'the answer',
    view: makeQuestionView({ revealed: true }),
    en: ['Wait', 'The answer is on the TV'],
    ru: ['Ждём', 'Ответ на экране'],
    canTouch: false,
  },
  {
    name: 'the chooser at the board',
    view: makeView(),
    en: ['Your turn', 'Say a theme and a price'],
    ru: ['Твой ход', 'Назови тему и цену'],
    canTouch: false,
  },
  {
    name: 'the others at the board',
    view: makeView({ chooser: 'lena' }),
    en: ['Wait', 'Лена chooses'],
    ru: ['Ждём', 'Выбирает Лена'],
    canTouch: false,
  },
  {
    name: 'a board without a chooser',
    view: makeView({ chooser: null }),
    en: ['Wait', 'Look at the TV'],
    ru: ['Ждём', 'Смотри на экран'],
    canTouch: false,
  },
  {
    name: 'the end of a round',
    view: makeView({ phase: 'roundEnd' }),
    en: ['The round is over', 'Look at the TV'],
    ru: ['Раунд окончен', 'Смотри на экран'],
    canTouch: false,
  },
  {
    name: 'the end of the game',
    view: makeView({ phase: 'finished' }),
    en: ['The game is over', 'Look at the TV'],
    ru: ['Игра окончена', 'Смотри на экран'],
    canTouch: false,
  },
  {
    name: 'a removed seat',
    view: makeQuestionView(open, {
      seats: [{ id: 'lena', name: 'Лена', score: 0, tested: true, color: 0 }],
    }),
    en: ['The host removed you', 'Ask the host if this is a mistake'],
    ru: ['Ведущий убрал тебя', 'Если это ошибка, скажи ведущему'],
    canTouch: false,
  },
];

describe('phoneMessage', () => {
  it.each(cases)(
    '$name, in both languages',
    ({ en, ru, canTouch, ...input }) => {
      expect(message(input, 'en')).toEqual({
        title: en[0],
        detail: en[1],
        canTouch,
      });
      expect(message(input, 'ru')).toEqual({
        title: ru[0],
        detail: ru[1],
        canTouch,
      });
    }
  );

  it('knows a tested button from the state too, after a reload', () => {
    const view = makeView({
      phase: 'lobby',
      seats: [{ id: 'misha', name: 'Миша', score: 0, tested: true, color: 0 }],
    });
    expect(message({ view }).title).toBe('It works');
  });

  it('a button test does not count as a press of a question', () =>
    expect(
      message({ view: makeQuestionView(), result: { result: 'tested' } }).title
    ).toBe('Wait'));

  it('a refused press does not lock the phone when Undo reopens the buzzer', () =>
    expect(
      message({ view: makeQuestionView(open), result: { result: 'closed' } })
    ).toEqual({ title: 'Press', detail: '', canTouch: true }));
});
