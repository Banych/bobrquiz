import type {
  Language,
  PublicView,
  SpecialType,
  SvoyakErrorCode,
} from '@application/dtos/svoyak.dto';
import type {
  PackPlace,
  PackProblem,
  PackProblemCode,
  PackWarning,
} from '@application/dtos/svoyak-pack.dto';

/** 0.12, or 0.004 when two decimals would show nothing. */
const inSeconds = (ms: number): string => (ms / 1000).toFixed(ms < 10 ? 3 : 2);

const MB = 1024 * 1024;
/** 3.1; a small file is not "0.0". */
const inMegabytes = (bytes: number): string =>
  (bytes > 0 ? Math.max(bytes / MB, 0.1) : 0).toFixed(1);

type ErrorTexts = Record<
  | SvoyakErrorCode
  | 'badInput'
  | 'signedOut'
  | 'rateLimited'
  | 'noConnection'
  | 'uploadLost'
  | 'unknown',
  string
>;

/** `detail` is a field or a line of the file, as it is written there. */
type ProblemTexts = Record<
  PackProblemCode,
  (detail?: string, limit?: number) => string
>;

/** `name` is the kind of cell. */
type WarningTexts = Record<PackWarning['code'], (name: string) => string>;

type SpecialTexts = Record<SpecialType, { name: string; rule: string }>;

const en = {
  gameName: 'Svoyak',
  loading: 'Loading…',
  languages: { en: 'EN', ru: 'RU' },
  deviceLanguage: 'Language of this device',
  seconds: (ms: number) => `${inSeconds(ms)} s`,
  scores: 'Scores',
  cancel: 'Cancel',

  /** The built-in question, on the TV and the remote. */
  warmUp: {
    title: 'Warm-up, no points',
    question: 'Which animal builds dams across rivers?',
    answer: 'The beaver',
  },

  /** What kind of cell was opened: its name, and what it changes. */
  special: {
    cat: {
      name: 'Beaver in a Bag',
      rule: 'Give the question to another player. Only they answer',
    },
    bonus: {
      name: 'Beaver’s Gift',
      rule: 'The points go to the player who chose',
    },
    double: { name: 'Double', rule: 'Right and wrong both count double' },
    thief: {
      name: 'Beaver Thief',
      rule: 'A right answer takes its points from the leader',
    },
    melt: {
      name: 'Leaky Dam',
      rule: 'The price falls until somebody presses',
    },
    all: {
      name: 'Everyone Writes',
      rule: 'Everybody types an answer, and a wrong one costs nothing',
    },
    swap: {
      name: 'Beaver Swap',
      rule: 'A right answer may swap scores with another player',
    },
    flip: {
      name: 'Upside Down',
      rule: 'A right answer may turn anybody’s plus into a minus, or back',
    },
  } satisfies SpecialTexts as SpecialTexts,
  noPoints: 'No points',
  /** The rule of a whole round. */
  noMinus: { name: 'No Minus', rule: 'A wrong answer costs nothing' },
  surprises: {
    name: 'Random Surprises',
    short: (count: number) => `Surprises: ${count}`,
    rule: (count: number) => `Questions with a surprise: ${count}`,
  },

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
    unknownCode: 'Check the code. Quiz codes start with JOIN-',
    toQuiz: 'Join a quiz instead',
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
    warmUp: 'Warm-up, no points',
    slowed: 'You start 0.2 s later',
    wasFirst: (name: string) => `${name} was first`,
    faster: (ms: number) => `${inSeconds(ms)} s faster than you`,
    late: 'Your press arrived too late',
    answered: 'You already answered',
    answeredDetail: 'Now the others may press',
    answerShown: 'The answer is on the TV',
    right: 'Correct',
    wrong: 'Wrong',
    giftForYou: 'A gift for you',
    giftFor: (name: string) => `For ${name}`,
    giveAway: 'Say who gets the question',
    answers: (name: string) => `${name} answers`,
    robbed: 'The beaver robbed you',
    yourTurn: 'Your turn',
    yourTurnDetail: 'Say a theme and a price',
    chooses: (name: string) => `${name} chooses`,
    lookAtTv: 'Look at the TV',
    place: (place: number) => `Place ${place}`,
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
    noClip: 'This clip cannot be played',
    roundOver: 'The round is over',
    finalTable: 'Final table',
  },

  remote: {
    title: 'Remote',
    tvLanguage: 'TV language',
    chooser: 'Who chooses',
    pickChooser: 'Pick a player',
    start: 'Start the game',
    warmUp: 'Warm-up question',
    slowLastWinner: 'The last winner starts 0.2 s later',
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
    showQuestion: 'Show question',
    givePoints: 'Give points',
    whoGetsIt: 'Who gets the question?',
    swapWith: 'Swap scores with whom?',
    flipWhose: 'Whose score to turn over?',
    takePrice: 'Take the price',
    price: 'Price',
    lowerPrice: 'Lower the price',
    raisePrice: 'Raise the price',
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
    backToLobby: 'Back to the lobby',
    returningToLobby: (seconds: number) => `Back to the lobby in ${seconds} s`,
    stay: 'Stay',
    signIn: 'Sign in',
    roundOver: 'The round is over',
    gameOver: 'The game is over',
    randomChooser: 'Random',
    endRound: 'End round',
    endRoundDetail: 'The cells that are left will not be played',
    nextRound: 'Next round',
    finish: 'Finish the game',
    finishDetail: 'The TV shows the final table',
    edit: 'Change',
    editPlayer: (name: string) => `Change: ${name}`,
    close: 'Close',
    score: 'Score',
    plusMinus: 'Plus or minus',
    setScore: 'Set the score',
    name: 'Name',
    rename: 'Rename',
    move: 'Move to another phone',
    moveDetail: (name: string) =>
      `Join on the new phone with the name ${name}. The old phone then stops working`,
    moving: 'Waiting for the new phone',
    cancelMove: 'Keep the old phone',
    remove: 'Remove from the game',
    removeDetail: 'Undo brings the player back',
  },

  packs: {
    title: 'Packs of questions',
    pageTitle: 'Pack of questions',
    none: 'No packs yet',
    create: 'New pack',
    ready: 'Ready to play',
    problemCount: (count: number) => `To fix: ${count}`,
    back: 'All games',
    titleLabel: 'Name of the pack',
    roundName: 'Name of the round',
    themeName: 'Name of the theme',
    addRound: 'Add a round',
    addTheme: 'Add a theme',
    addCell: (theme: string) => `Add a question: ${theme}`,
    removeRound: 'Delete the round',
    removeTheme: (theme: string) => `Delete the theme: ${theme}`,
    removeCell: 'Delete the question',
    removeCellDetail: 'Its price leaves the board',
    confirmRemove: 'Delete',
    removeQuestionsDetail: 'Its questions go with it',
    pickCell: 'Pick a price to edit its question',
    price: 'Price',
    type: 'Kind of question',
    normal: 'Normal',
    points: 'Points of the gift, plus or minus',
    noPointsYet: (price: number) => `Empty means the price: ${price}`,
    badPoints: (limit: number) =>
      `Not used: a whole number up to ${limit} is needed`,
    question: 'Question',
    checked: 'I checked the facts',
    isChecked: 'checked',
    unchecked: (count: number) => `Facts not checked yet: ${count}`,
    showOnTv: 'Show as on the TV',
    close: 'Close',
    unsaved: 'Not saved yet',
    leaveTitle: 'Leave without saving?',
    leaveDetail: 'Your changes will be lost',
    leave: 'Leave',
    pasteTitle: 'Paste a whole pack',
    showText: 'Show this pack as text',
    load: 'Put it into the editor',
    clearText: 'Clear the text',
    clearTextDetail: 'What you pasted or corrected here will be lost',
    pasteFirst: 'Put the pasted text into the editor first, or clear it',
    loaded: 'It is in the editor. Look through it and save',
    howTo:
      'Copy the prompt, add your wishes, give it to Claude, and paste the answer here',
    copyPrompt: 'Copy prompt',
    copied: 'Copied',
    copyFailed: 'Copying did not work. Select the text and copy it yourself',
    checkFacts: 'Check the facts yourself',
    paste: 'Pack as text',
    save: 'Save the pack',
    saving: 'Saving…',
    saved: 'Saved',
    replaceTitle: 'Replace the questions?',
    replaceDetail:
      'The pasted questions take the place of those in the editor. Nothing is stored until you save',
    replace: 'Replace',
    remove: 'Delete the pack',
    removeTitle: 'Delete this pack?',
    removeDetail:
      'This cannot be undone. Games made from it stay, but lose its sounds, videos and pictures',
    noProblems: 'No mistakes found',
    preview: 'Preview',
    answer: 'Answer',
    note: 'Note for the host',
    hasProblem: 'has a mistake',
    surprises: 'Random Surprises: how many normal questions become special',
    warnings: {
      repeated: (name) => `${name}: one in a pack is enough`,
      inLastRound: (name) =>
        `${name}: in the last round it may decide the game`,
    } satisfies WarningTexts as WarningTexts,
    longQuestion: (length: number) =>
      `Long question, ${length} characters: it may be hard to read on the TV`,
    supergameLater: 'The supergame is saved, but it cannot be played yet',
    newGame: 'New game',
    saveFirst: 'Save the pack first',
    fixFirst: 'Fix the mistakes first',
    pack: 'Pack',
    supergame: 'Supergame',
    round: (number: number) => `round ${number}`,
    theme: (number: number) => `theme ${number}`,
    cell: (number: number) => `cell ${number}`,
    problems: {
      notJson: (line) => `The text breaks off or has a typo at line ${line}`,
      tooLong: (field, limit) =>
        `Too long${field ? `: ${field}` : ''}, at most ${limit} characters`,
      unknownField: (field) => `Unknown field: ${field}`,
      wrongType: (field) => `Wrong kind of value${field ? `: ${field}` : ''}`,
      badValue: (field) =>
        `Missing or not allowed value${field ? `: ${field}` : ''}`,
      questionMissing: () => 'The question is missing',
      answerMissing: () => 'The answer is missing',
      badPrice: (_, limit) =>
        `The price must be a whole number from 1 to ${limit}`,
      none: (field) => `Nothing here: ${field}`,
      tooMany: (field, limit) => `Too many: ${field}, at most ${limit}`,
      notSupportedYet: (field) => `Cannot be played yet: ${field}`,
    } satisfies ProblemTexts as ProblemTexts,
    clips: {
      add: 'Add a sound, video or picture',
      addToAnswer: 'Add a clip to the answer',
      choose: 'Which file?',
      newFile: 'Upload a new file',
      alreadyHere: 'Already in this pack',
      question: {
        sound: 'Sound for the question',
        video: 'Video for the question',
        image: 'Picture for the question',
      },
      answer: {
        sound: 'Sound for the answer',
        video: 'Video for the answer',
        image: 'Picture for the answer',
      },
      kinds: { sound: 'sound', video: 'video', image: 'picture' },
      /** While its kind is not known. */
      fields: {
        clip: 'a sound, video or picture in the question',
        answerClip: 'a sound, video or picture in the answer',
      },
      size: (bytes: number) => `${inMegabytes(bytes)} MB`,
      play: 'Play',
      pause: 'Pause',
      fromStart: 'From the start',
      start: 'Start',
      end: 'End',
      moveStart: 'Move the start',
      moveEnd: 'Move the end',
      startHere: 'Set start here',
      endHere: 'Set end here',
      takeOff: 'Take off',
      uploading: (name: string, percent: number) =>
        `Uploading ${name}: ${percent}%`,
      stopping: 'Cancelling…',
      waiting: (name: string) =>
        `Uploaded: ${name}. It is in the list of clips`,
      failed: (name: string) => `Not uploaded: ${name}`,
      cannotPlay: 'This browser cannot play the file',
      answerOnTv: 'Show the answer as on the TV',
      list: (count: number) => `Clips of this pack: ${count}`,
      space: (used: number, limit: number) =>
        `All packs together take ${inMegabytes(used)} of ${Math.round(limit / MB)} MB`,
      usedIn: 'Used in:',
      unused: 'Not used',
      remove: (name: string) => `Delete the file: ${name}`,
      removeDetail: 'This cannot be undone',
      leaveDetail: 'The upload will stop, and unsaved changes will be lost',
      waitForUpload: 'Wait for the upload to end, or cancel it',
    },
    /** On the right answer; also used by the TV. */
    link: {
      label: 'Link for the answer: YouTube, a picture or a page',
      start: 'Start, in seconds',
      end: 'End, in seconds',
      test: 'Test link',
      kinds: {
        youtube: 'The TV plays this video. YouTube may show an ad first',
        image: 'The TV shows this picture',
        site: 'The TV shows a button that opens this page',
      },
      notHttps: 'The link must start with https://',
      tooLong: 'The link is too long. Use a shorter one',
      endsTooEarly: 'The end must come after the start',
      unused: 'Not used: the TV shows the clip of the answer instead',
      open: 'Open the page',
      video: 'Video for the answer',
      picture: 'Picture for the answer',
    },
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
    packInvalid: 'The pack has mistakes. Fix them first',
    tooManyPacks: 'You have too many packs. Delete one first',
    clipType:
      'This file does not fit. Use MP3, M4A, MP4, WebM, JPEG, PNG, GIF or WebP; convert an iPhone MOV to MP4',
    clipTooBig: 'The file is too big, at most 25 MB',
    clipsFull:
      'No space left: all packs together hold 400 MB and 200 files. Delete some first',
    clipMissing: 'A sound, video or picture is missing. Upload it again',
    clipInUse: 'A question uses this file. Take it off there and save first',
    badInput: 'Check what you typed',
    signedOut: 'You are signed out. Sign in again',
    rateLimited: 'Too many tries. Wait a minute',
    noConnection: 'No connection',
    uploadLost: 'The connection was lost. Try again',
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
  cancel: 'Отмена',

  warmUp: {
    title: 'Разминка, без очков',
    question: 'Какой зверь строит плотины на реках?',
    answer: 'Бобр',
  },

  special: {
    cat: {
      name: 'Бобр в мешке',
      rule: 'Отдай вопрос другому игроку. Отвечает только он',
    },
    bonus: {
      name: 'Подарок от бобра',
      rule: 'Очки получает тот, кто выбирал',
    },
    double: {
      name: 'Двойная цена',
      rule: 'Верно и неверно считаются вдвойне',
    },
    thief: {
      name: 'Бобр-воришка',
      rule: 'За верный ответ очки заберут у лидера',
    },
    melt: {
      name: 'Плотина течёт',
      rule: 'Цена падает, пока никто не нажал',
    },
    all: {
      name: 'Пишут все',
      rule: 'Каждый пишет свой ответ, за ошибку ничего не снимают',
    },
    swap: {
      name: 'Бобр-меняла',
      rule: 'За верный ответ можно поменяться очками',
    },
    flip: {
      name: 'Вверх дном',
      rule: 'За верный ответ можно перевернуть любой счёт: плюс станет минусом или наоборот',
    },
  },
  noPoints: 'Без очков',
  noMinus: { name: 'Без минуса', rule: 'За неверный ответ очки не снимают' },
  surprises: {
    name: 'Случайные сюрпризы',
    short: (count) => `Сюрпризы: ${count}`,
    rule: (count) => `Вопросов с сюрпризом: ${count}`,
  },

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
    unknownCode: 'Проверь код. Коды квиза начинаются с JOIN-',
    toQuiz: 'Войти в квиз',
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
    warmUp: 'Разминка, без очков',
    slowed: 'Ты стартуешь на 0,2 с позже',
    wasFirst: (name) => `Быстрее всех: ${name}`,
    faster: (ms) => `на ${inSecondsRu(ms)} с быстрее тебя`,
    late: 'Нажатие пришло слишком поздно',
    answered: 'Ответ уже был',
    answeredDetail: 'Теперь жмут остальные',
    answerShown: 'Ответ на экране',
    right: 'Верно',
    wrong: 'Неверно',
    giftForYou: 'Подарок тебе',
    giftFor: (name) => `Получает ${name}`,
    giveAway: 'Скажи, кому отдать вопрос',
    answers: (name) => `Отвечает ${name}`,
    robbed: 'Бобр тебя обокрал',
    yourTurn: 'Твой ход',
    yourTurnDetail: 'Назови тему и цену',
    chooses: (name) => `Выбирает ${name}`,
    lookAtTv: 'Смотри на экран',
    place: (place) => `${place}-е место`,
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
    noClip: 'Этот клип не играет',
    roundOver: 'Раунд окончен',
    finalTable: 'Итоги игры',
  },

  remote: {
    title: 'Пульт',
    tvLanguage: 'Язык на экране',
    chooser: 'Кто выбирает',
    pickChooser: 'Выбери игрока',
    start: 'Начать игру',
    warmUp: 'Вопрос для разминки',
    slowLastWinner: 'Последний победитель стартует на 0,2 с позже',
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
    showQuestion: 'Показать вопрос',
    givePoints: 'Дать очки',
    whoGetsIt: 'Кому отдать вопрос?',
    swapWith: 'С кем поменяться очками?',
    flipWhose: 'Чей счёт перевернуть?',
    takePrice: 'Взять цену',
    price: 'Цена',
    lowerPrice: 'Снизить цену',
    raisePrice: 'Поднять цену',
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
    backToLobby: 'К списку игроков',
    returningToLobby: (seconds) => `К списку игроков через ${seconds} с`,
    stay: 'Остаться',
    signIn: 'Войти в аккаунт',
    roundOver: 'Раунд окончен',
    gameOver: 'Игра окончена',
    randomChooser: 'Случайно',
    endRound: 'Закончить раунд',
    endRoundDetail: 'Оставшиеся вопросы не будут сыграны',
    nextRound: 'Следующий раунд',
    finish: 'Закончить игру',
    finishDetail: 'На экране появятся итоги',
    edit: 'Изменить',
    editPlayer: (name) => `Изменить: ${name}`,
    close: 'Закрыть',
    score: 'Счёт',
    plusMinus: 'Плюс или минус',
    setScore: 'Поставить счёт',
    name: 'Имя',
    rename: 'Переименовать',
    move: 'Перенести на другой телефон',
    moveDetail: (name) =>
      `Войди с нового телефона под именем ${name}. Старый телефон перестанет работать`,
    moving: 'Ждём новый телефон',
    cancelMove: 'Оставить старый телефон',
    remove: 'Убрать из игры',
    removeDetail: 'Отмена вернёт игрока',
  },

  packs: {
    title: 'Наборы вопросов',
    pageTitle: 'Набор вопросов',
    none: 'Наборов пока нет',
    create: 'Новый набор',
    ready: 'Можно играть',
    problemCount: (count) => `Исправить: ${count}`,
    back: 'Все игры',
    titleLabel: 'Название набора',
    roundName: 'Название раунда',
    themeName: 'Название темы',
    addRound: 'Добавить раунд',
    addTheme: 'Добавить тему',
    addCell: (theme) => `Добавить вопрос: ${theme}`,
    removeRound: 'Удалить раунд',
    removeTheme: (theme) => `Удалить тему: ${theme}`,
    removeCell: 'Удалить вопрос',
    removeCellDetail: 'Его цена исчезнет с табло',
    confirmRemove: 'Удалить',
    removeQuestionsDetail: 'Вопросы удалятся вместе с названием',
    pickCell: 'Нажми на цену, чтобы изменить вопрос',
    price: 'Цена',
    type: 'Вид вопроса',
    normal: 'Обычный',
    points: 'Очки за подарок, плюс или минус',
    noPointsYet: (price) => `Пусто: столько, сколько цена, ${price}`,
    badPoints: (limit) => `Не считается: нужно целое число до ${limit}`,
    question: 'Вопрос',
    checked: 'Факты проверены',
    isChecked: 'проверено',
    unchecked: (count) => `Факты ещё не проверены: ${count}`,
    showOnTv: 'Показать как на экране',
    close: 'Закрыть',
    unsaved: 'Ещё не сохранено',
    leaveTitle: 'Уйти без сохранения?',
    leaveDetail: 'Изменения пропадут',
    leave: 'Уйти',
    pasteTitle: 'Вставить готовый набор',
    showText: 'Показать этот набор текстом',
    load: 'Перенести в редактор',
    clearText: 'Очистить текст',
    clearTextDetail: 'Всё, что вставлено или исправлено здесь, пропадёт',
    pasteFirst: 'Сначала перенеси вставленный текст в редактор или очисти его',
    loaded: 'Набор в редакторе. Просмотри его и сохрани',
    howTo:
      'Скопируй запрос, допиши свои пожелания, отправь нейросети и вставь ответ сюда',
    copyPrompt: 'Скопировать запрос',
    copied: 'Скопировано',
    copyFailed: 'Не получилось. Выдели текст и скопируй сам',
    checkFacts: 'Проверь факты самостоятельно',
    paste: 'Набор в виде текста',
    save: 'Сохранить набор',
    saving: 'Сохраняем…',
    saved: 'Сохранено',
    replaceTitle: 'Заменить вопросы?',
    replaceDetail:
      'Вставленные вопросы заменят те, что в редакторе. До сохранения ничего не запишется',
    replace: 'Заменить',
    remove: 'Удалить набор',
    removeTitle: 'Удалить этот набор?',
    removeDetail:
      'Вернуть его будет нельзя. Игры с ним останутся, но без его звуков, видео и картинок',
    noProblems: 'Ошибок нет',
    preview: 'Как это выглядит',
    answer: 'Ответ',
    note: 'Заметка для ведущего',
    hasProblem: 'есть ошибка',
    surprises: 'Случайные сюрпризы: сколько обычных вопросов станут особыми',
    warnings: {
      repeated: (name) => `${name}: на весь набор хватит одного`,
      inLastRound: (name) =>
        `${name}: в последнем раунде может решить всю игру`,
    },
    longQuestion: (length) =>
      `Длинный вопрос, символов: ${length}. На экране его будет трудно читать`,
    supergameLater: 'Суперигра сохранена, но сыграть её пока нельзя',
    newGame: 'Новая игра',
    saveFirst: 'Сначала сохрани набор',
    fixFirst: 'Сначала исправь ошибки',
    pack: 'Набор',
    supergame: 'Суперигра',
    round: (number) => `раунд ${number}`,
    theme: (number) => `тема ${number}`,
    cell: (number) => `вопрос ${number}`,
    problems: {
      notJson: (line) => `Текст обрывается или в нём опечатка, строка ${line}`,
      tooLong: (field, limit) =>
        `Слишком длинно${field ? `: ${field}` : ''}, можно символов: ${limit}`,
      unknownField: (field) => `Неизвестное поле: ${field}`,
      wrongType: (field) => `Значение не того вида${field ? `: ${field}` : ''}`,
      badValue: (field) =>
        `Значения нет, или оно не подходит${field ? `: ${field}` : ''}`,
      questionMissing: () => 'Нет вопроса',
      answerMissing: () => 'Нет ответа',
      badPrice: (_, limit) => `Цена должна быть целым числом от 1 до ${limit}`,
      none: (field) => `Здесь пусто: ${field}`,
      tooMany: (field, limit) => `Слишком много: ${field}, можно ${limit}`,
      notSupportedYet: (field) => `Сыграть пока нельзя: ${field}`,
    },
    clips: {
      add: 'Добавить звук, видео или картинку',
      addToAnswer: 'Добавить клип к ответу',
      choose: 'Какой файл?',
      newFile: 'Загрузить новый файл',
      alreadyHere: 'Уже в этом наборе',
      question: {
        sound: 'Звук к вопросу',
        video: 'Видео к вопросу',
        image: 'Картинка к вопросу',
      },
      answer: {
        sound: 'Звук к ответу',
        video: 'Видео к ответу',
        image: 'Картинка к ответу',
      },
      kinds: { sound: 'звук', video: 'видео', image: 'картинка' },
      fields: {
        clip: 'звук, видео или картинка в вопросе',
        answerClip: 'звук, видео или картинка в ответе',
      },
      size: (bytes) => `${inMegabytes(bytes).replace('.', ',')} МБ`,
      play: 'Играть',
      pause: 'Пауза',
      fromStart: 'С начала',
      start: 'Начало',
      end: 'Конец',
      moveStart: 'Сдвинуть начало',
      moveEnd: 'Сдвинуть конец',
      startHere: 'Начать отсюда',
      endHere: 'Закончить здесь',
      takeOff: 'Убрать',
      uploading: (name, percent) => `Загружается ${name}: ${percent}%`,
      stopping: 'Отменяем…',
      waiting: (name) => `Загружено: ${name}. Файл ждёт в списке клипов`,
      failed: (name) => `Не загружено: ${name}`,
      cannotPlay: 'Этот браузер не может открыть файл',
      answerOnTv: 'Показать ответ как на экране',
      list: (count) => `Клипы этого набора: ${count}`,
      space: (used, limit) =>
        `Все наборы вместе занимают ${inMegabytes(used).replace('.', ',')} из ${Math.round(limit / MB)} МБ`,
      usedIn: 'Стоит в вопросах:',
      unused: 'Нигде не стоит',
      remove: (name) => `Удалить файл: ${name}`,
      removeDetail: 'Вернуть его будет нельзя',
      leaveDetail: 'Загрузка прервётся, а несохранённые изменения пропадут',
      waitForUpload: 'Дождись конца загрузки или отмени её',
    },
    link: {
      label: 'Ссылка к ответу: YouTube, картинка или страница',
      start: 'Начало, в секундах',
      end: 'Конец, в секундах',
      test: 'Проверить ссылку',
      kinds: {
        youtube: 'Экран покажет это видео. YouTube может начать с рекламы',
        image: 'Экран покажет эту картинку',
        site: 'На экране будет кнопка, которая откроет эту страницу',
      },
      notHttps: 'Ссылка должна начинаться с https://',
      tooLong: 'Ссылка слишком длинная. Нужна короче',
      endsTooEarly: 'Конец должен быть позже начала',
      unused: 'Не используется: экран покажет клип ответа',
      open: 'Открыть страницу',
      video: 'Видео к ответу',
      picture: 'Картинка к ответу',
    },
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
    packInvalid: 'В наборе есть ошибки. Сначала исправь их',
    tooManyPacks: 'Наборов слишком много. Сначала удали один',
    clipType:
      'Этот файл не подходит. Можно MP3, M4A, MP4, WebM, JPEG, PNG, GIF и WebP; MOV с айфона сначала преобразуй в MP4',
    clipTooBig: 'Файл слишком большой, можно до 25 МБ',
    clipsFull:
      'Места нет: на все наборы 400 МБ и 200 файлов. Сначала удали лишние',
    clipMissing: 'Не хватает звука, видео или картинки. Загрузи файл ещё раз',
    clipInUse: 'Файл стоит в вопросе. Сначала убери его там и сохрани набор',
    badInput: 'Проверь, что введено',
    signedOut: 'Нужно снова войти в аккаунт',
    rateLimited: 'Слишком много попыток. Подожди минуту',
    noConnection: 'Нет связи',
    uploadLost: 'Связь прервалась. Попробуй ещё раз',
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

/** "Round 1, Бобры, cell 2": names as written, else counted. */
export const placeText = (
  language: Language,
  { supergame, round, theme, cell }: PackPlace
): string => {
  const { packs } = svoyakText[language];
  const steps = [
    supergame && packs.supergame,
    round && (round.label ?? packs.round(round.index + 1)),
    theme && (theme.label ?? packs.theme(theme.index + 1)),
    cell && (cell.label ?? packs.cell(cell.index + 1)),
  ];
  return steps.filter(Boolean).join(', ') || packs.pack;
};

export const problemText = (
  language: Language,
  { code, detail, limit }: PackProblem
): string => {
  const text = svoyakText[language];
  // The editor has a field for it, with this name
  const field =
    detail === 'surprises' ? `${text.surprises.name} (${detail})` : detail;
  return text.packs.problems[code](field, limit);
};

/**
 * What is different about the current round, in the order it is shown; `short`
 * is for a heading that needs its place for more.
 */
export const roundRules = (
  { noMinus, surprises }: Pick<PublicView, 'noMinus' | 'surprises'>,
  text: SvoyakText
): { name: string; short: string; rule: string }[] => [
  ...(noMinus ? [{ ...text.noMinus, short: text.noMinus.name }] : []),
  ...(surprises > 0
    ? [
        {
          name: text.surprises.name,
          short: text.surprises.short(surprises),
          rule: text.surprises.rule(surprises),
        },
      ]
    : []),
];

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
