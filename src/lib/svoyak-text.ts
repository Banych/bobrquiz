import type { Language, SvoyakErrorCode } from '@application/dtos/svoyak.dto';

/** 0.12, or 0.004 when two decimals would show nothing. */
const inSeconds = (ms: number): string => (ms / 1000).toFixed(ms < 10 ? 3 : 2);

type ErrorTexts = Record<
  | SvoyakErrorCode
  | 'badInput'
  | 'signedOut'
  | 'rateLimited'
  | 'noConnection'
  | 'unknown',
  string
>;

const en = {
  gameName: 'Svoyak',
  loading: 'Loading…',
  languages: { en: 'EN', ru: 'RU' },
  deviceLanguage: 'Language of this device',
  seconds: (ms: number) => `${inSeconds(ms)} s`,
  scores: 'Scores',

  join: {
    title: 'Join the game',
    code: 'Game code',
    name: 'Your name',
    button: 'Join',
    joining: 'Joining…',
    askHost: 'Ask the host to add you again',
    already: 'This phone is already in the game',
    back: 'Back to my button',
    someoneElse: 'Or join as someone else',
  },

  phone: {
    title: 'Your button',
    score: 'Score',
    test: 'Test your button',
    testDetail: 'Press it once',
    works: 'It works',
    worksDetail: 'The game starts soon',
    press: 'Press',
    wait: 'Wait',
    waitForBuzzer: 'Press when the button lights up',
    tooEarly: 'Too early',
    blocked: 'Blocked for 2 seconds',
    pressed: 'Pressed',
    pressedDetail: 'Finding out who was first',
    answerAloud: 'Answer aloud',
    forPrice: (price: number) => `for ${price}`,
    wasFirst: (name: string) => `${name} was first`,
    faster: (ms: number) => `${inSeconds(ms)} s faster than you`,
    late: 'Your press arrived too late',
    answered: 'You already answered',
    answeredDetail: 'Now the others may press',
    answerShown: 'The answer is on the TV',
    yourTurn: 'Your turn',
    yourTurnDetail: 'Say a theme and a price',
    chooses: (name: string) => `${name} chooses`,
    lookAtTv: 'Look at the TV',
    roundOver: 'The round is over',
    gameOver: 'The game is over',
    removed: 'The host removed you',
    removedDetail: 'Ask the host if this is a mistake',
    notSent: 'Your press was not sent. Press again',
  },

  tv: {
    title: 'TV',
    start: 'Start the show',
    startDetail: 'You will hear a short test sound',
    scan: 'Scan the code or open',
    qr: 'QR code for joining',
    code: 'Game code',
    nobodyYet: 'Waiting for players',
    tested: 'button works',
    round: (number: number, count: number) => `Round ${number} of ${count}`,
    chooses: (name: string) => `${name} chooses`,
    pressNow: 'Press!',
    answers: (name: string) => `${name} answers`,
    rightAnswer: 'Right answer',
    roundOver: 'The round is over',
    finalTable: 'Final table',
  },

  remote: {
    title: 'Remote',
    tvLanguage: 'TV language',
    chooser: 'Who chooses',
    pickChooser: 'Pick a player',
    start: 'Start the game',
    noPlayers: 'Nobody has joined yet',
    players: 'Players',
    tested: 'button works',
    notTested: 'button not tested',
    board: 'Board',
    randomCell: 'Random cell',
    played: 'played',
    question: 'Question',
    rightAnswer: 'Right answer',
    note: 'Note for the host',
    openBuzzer: 'Open buzzer',
    buzzerOpen: 'The buzzer is open',
    nobodyKnows: 'Nobody knows',
    presses: 'Presses',
    late: 'arrived late',
    answers: (name: string) => `${name} answers`,
    wrong: 'Wrong',
    correct: 'Correct',
    undo: 'Undo',
    backToBoard: 'Back to the board',
    returning: (seconds: number) => `Back to the board in ${seconds} s`,
    stay: 'Stay',
    signIn: 'Sign in',
    roundOver: 'The round is over',
    gameOver: 'The game is over',
  },

  games: {
    title: 'Svoyak games',
    none: 'No games yet',
    newTestGame: 'New test game',
    tvLanguage: 'TV language',
    creating: 'Creating…',
    tv: 'TV',
    remote: 'Remote',
    phases: {
      lobby: 'Not started',
      board: 'In progress',
      question: 'In progress',
      roundEnd: 'In progress',
      finished: 'Finished',
    },
  },

  errors: {
    notFound: 'Game not found. Check the code',
    nameTaken: 'That name is taken. Pick another one',
    gameFull: 'This game is full',
    gameOver: 'This game is over',
    stale: 'The game moved on, check and tap again',
    nothingToUndo: 'Nothing to undo',
    busy: 'The game is busy. Try again',
    notNow: 'Not possible right now',
    packIncomplete: 'Some questions are not finished',
    badInput: 'Check what you typed',
    signedOut: 'You are signed out. Sign in again',
    rateLimited: 'Too many tries. Wait a minute',
    noConnection: 'No connection',
    unknown: 'Something went wrong. Try again',
  } satisfies ErrorTexts as ErrorTexts,
};

/** One key per text; functions where a value goes in. */
export type SvoyakText = typeof en;

const inSecondsRu = (ms: number): string => inSeconds(ms).replace('.', ',');

const ru: SvoyakText = {
  gameName: 'Своя игра',
  loading: 'Загрузка…',
  languages: { en: 'EN', ru: 'RU' },
  deviceLanguage: 'Язык этого устройства',
  seconds: (ms) => `${inSecondsRu(ms)} с`,
  scores: 'Счёт',

  join: {
    title: 'Войти в игру',
    code: 'Код игры',
    name: 'Твоё имя',
    button: 'Войти',
    joining: 'Входим…',
    askHost: 'Попроси ведущего добавить тебя снова',
    already: 'Этот телефон уже в игре',
    back: 'Вернуться к моей кнопке',
    someoneElse: 'Или войти под другим именем',
  },

  phone: {
    title: 'Твоя кнопка',
    score: 'Счёт',
    test: 'Проверь кнопку',
    testDetail: 'Нажми один раз',
    works: 'Работает',
    worksDetail: 'Игра скоро начнётся',
    press: 'Жми',
    wait: 'Ждём',
    waitForBuzzer: 'Жми, когда кнопка загорится',
    tooEarly: 'Слишком рано',
    blocked: 'Кнопка не работает 2 секунды',
    pressed: 'Есть',
    pressedDetail: 'Смотрим, кто был первым',
    answerAloud: 'Отвечай вслух',
    forPrice: (price) => `за ${price}`,
    wasFirst: (name) => `Быстрее всех: ${name}`,
    faster: (ms) => `на ${inSecondsRu(ms)} с быстрее тебя`,
    late: 'Нажатие пришло слишком поздно',
    answered: 'Ответ уже был',
    answeredDetail: 'Теперь жмут остальные',
    answerShown: 'Ответ на экране',
    yourTurn: 'Твой ход',
    yourTurnDetail: 'Назови тему и цену',
    chooses: (name) => `Выбирает ${name}`,
    lookAtTv: 'Смотри на экран',
    roundOver: 'Раунд окончен',
    gameOver: 'Игра окончена',
    removed: 'Ведущий убрал тебя',
    removedDetail: 'Если это ошибка, скажи ведущему',
    notSent: 'Нажатие не отправилось. Нажми ещё раз',
  },

  tv: {
    title: 'Экран',
    start: 'Начать показ',
    startDetail: 'Прозвучит короткий сигнал для проверки',
    scan: 'Наведи камеру или открой',
    qr: 'Код для входа с телефона',
    code: 'Код игры',
    nobodyYet: 'Ждём игроков',
    tested: 'кнопка работает',
    round: (number, count) => `Раунд ${number} из ${count}`,
    chooses: (name) => `Выбирает ${name}`,
    pressNow: 'Жмите!',
    answers: (name) => `Отвечает ${name}`,
    rightAnswer: 'Правильный ответ',
    roundOver: 'Раунд окончен',
    finalTable: 'Итоги игры',
  },

  remote: {
    title: 'Пульт',
    tvLanguage: 'Язык на экране',
    chooser: 'Кто выбирает',
    pickChooser: 'Выбери игрока',
    start: 'Начать игру',
    noPlayers: 'Пока никто не вошёл',
    players: 'Игроки',
    tested: 'кнопка работает',
    notTested: 'кнопка не проверена',
    board: 'Табло',
    randomCell: 'Случайный вопрос',
    played: 'сыграно',
    question: 'Вопрос',
    rightAnswer: 'Правильный ответ',
    note: 'Заметка для ведущего',
    openBuzzer: 'Открыть кнопки',
    buzzerOpen: 'Кнопки открыты',
    nobodyKnows: 'Никто не знает',
    presses: 'Нажатия',
    late: 'опоздание',
    answers: (name) => `Отвечает ${name}`,
    wrong: 'Неверно',
    correct: 'Верно',
    undo: 'Отменить',
    backToBoard: 'К табло',
    returning: (seconds) => `К табло через ${seconds} с`,
    stay: 'Остаться',
    signIn: 'Войти в аккаунт',
    roundOver: 'Раунд окончен',
    gameOver: 'Игра окончена',
  },

  games: {
    title: 'Своя игра',
    none: 'Игр пока нет',
    newTestGame: 'Новая пробная игра',
    tvLanguage: 'Язык на экране',
    creating: 'Создаём…',
    tv: 'Экран',
    remote: 'Пульт',
    phases: {
      lobby: 'Не начата',
      board: 'Идёт',
      question: 'Идёт',
      roundEnd: 'Идёт',
      finished: 'Окончена',
    },
  },

  errors: {
    notFound: 'Игра не найдена. Проверь код',
    nameTaken: 'Это имя занято. Выбери другое',
    gameFull: 'В игре нет мест',
    gameOver: 'Эта игра уже окончена',
    stale: 'Игра ушла вперёд, проверь и нажми ещё раз',
    nothingToUndo: 'Отменять нечего',
    busy: 'Игра занята. Попробуй ещё раз',
    notNow: 'Сейчас это невозможно',
    packIncomplete: 'Не все вопросы готовы',
    badInput: 'Проверь, что введено',
    signedOut: 'Нужно снова войти в аккаунт',
    rateLimited: 'Слишком много попыток. Подожди минуту',
    noConnection: 'Нет связи',
    unknown: 'Что-то пошло не так. Попробуй ещё раз',
  },
};

/** Every text of this mode that people see; a pack is shown as written. */
export const svoyakText: Record<Language, SvoyakText> = { en, ru };

/** The text for an error's code; an unknown code gives the general one. */
export const errorText = (language: Language, code: string): string => {
  const { errors } = svoyakText[language];
  return Object.hasOwn(errors, code)
    ? errors[code as keyof ErrorTexts]
    : errors.unknown;
};

/** 'ru' when Russian is the browser's first choice, else 'en'. */
export function languageOf(acceptLanguage: string | null): Language {
  const [first] = (acceptLanguage ?? '')
    .split(',')
    .map((entry) => {
      const [tag, ...parameters] = entry.trim().toLowerCase().split(';');
      const quality = parameters.find((value) => value.trim().startsWith('q='));
      return { tag, quality: quality ? Number(quality.trim().slice(2)) : 1 };
    })
    .sort((a, b) => b.quality - a.quality);
  return /^ru(-|$)/.test(first.tag) ? 'ru' : 'en';
}
