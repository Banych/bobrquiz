/**
 * Twelve scripted phones on the svoyak buzzer (README, "Svoyak buzzer"). Run
 * with `yarn svoyak:buzz-test`, which loads `.env.local`.
 *
 * - HOST_COOKIE: makes test games on a local server and plays them by itself.
 * - JOIN_CODE: only joins and presses, while a person opens the buzzer from the
 *   remote. The only way to run it against production.
 *
 * Every phone has a connection of its own, polls like the real one, and presses
 * 200-700 ms after it saw the opening. One more connection stands for the TV.
 *
 * Exit 0 when every press was answered and every winner is right, 1 when not,
 * 2 when the test could not run. Time alone never fails it.
 */
import { createClient } from '@supabase/supabase-js';
import type { HostAction, PublicView } from '@application/dtos/svoyak.dto';
import { PRESS_WINDOW_MS } from '@domain/svoyak/buzzer';
import {
  gamePath,
  joinGame,
  postSvoyak,
  sendPress,
  SvoyakRequestError,
  svoyakRequest,
  type Joined,
} from '@lib/svoyak-api';
import { isViewOf } from '@lib/svoyak-live';
import { failuresOf, reportOn, type Opening } from './svoyak-buzz-report';

const SEATS = 12;
const LOCAL_OPENINGS = 30;
const PRODUCTION_OPENINGS = 20;
const MIN_DELAY_MS = 200;
const MAX_DELAY_MS = 700;
/** As in `use-svoyak-public.ts`. */
const QUESTION_POLL_MS = 1000;
const POLL_MS = 3000;
const STEP_TIMEOUT_MS = 15_000;
/** The join limit counts a minute. */
const JOIN_RETRY_MS = 10_000;
const JOIN_TRIES = 8;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const until = async (
  what: string,
  isTrue: () => boolean,
  timeoutMs = STEP_TIMEOUT_MS
): Promise<void> => {
  const end = performance.now() + timeoutMs;
  while (!isTrue()) {
    if (performance.now() > end) throw new Error(`Timed out: ${what}`);
    await sleep(20);
  }
};

/** The session of a production host must not leave their browser. */
const isLocal = (url: string): boolean =>
  /^(localhost|\[::1\]|(127|10)(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2})$/.test(
    new URL(url).hostname
  );

/** The phone's own request code asks for paths; here they need a server. */
const sendPathsTo = (baseUrl: string): void => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    realFetch(
      typeof input === 'string' && input.startsWith('/')
        ? new URL(input, baseUrl)
        : input,
      init
    );
};

type Screen = {
  view: () => PublicView | null;
  /** `refresh` broadcasts, which a join sends. */
  refreshes: () => number;
  /** Views that a poll brought before their broadcast did. */
  fromPolls: () => number;
  stop: () => Promise<void>;
};

/** One device: its own socket, and polling at the phone's pace. */
const openScreen = async (
  gameId: string,
  onView: (view: PublicView) => void
): Promise<Screen> => {
  let shown: PublicView | null = null;
  let refreshes = 0;
  let fromPolls = 0;
  let isStopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (view: PublicView): boolean => {
    if (isStopped || (shown && view.version <= shown.version)) return false;
    shown = view;
    onView(view);
    return true;
  };
  const poll = async (): Promise<void> => {
    const isFirst = shown === null;
    // The next poll is the retry, as on the phone
    const view = await svoyakRequest<PublicView>(gamePath(gameId)).catch(
      () => null
    );
    if (view && show(view) && !isFirst) fromPolls += 1;
    if (isStopped) return;
    timer = setTimeout(
      () => void poll(),
      shown?.phase === 'question' ? QUESTION_POLL_MS : POLL_MS
    );
  };

  const client = createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  let isSubscribed = false;
  client
    .channel(`svoyak:${gameId}`)
    .on('broadcast', { event: 'state' }, ({ payload }) => {
      if (isViewOf(gameId, payload)) show(payload);
    })
    .on('broadcast', { event: 'refresh' }, () => {
      refreshes += 1;
    })
    .subscribe((status) => {
      isSubscribed = status === 'SUBSCRIBED';
    });
  await until('subscribing to the game', () => isSubscribed);
  await poll();

  return {
    view: () => shown,
    refreshes: () => refreshes,
    fromPolls: () => fromPolls,
    stop: async () => {
      isStopped = true;
      clearTimeout(timer);
      await client.removeAllChannels();
    },
  };
};

type Room = {
  gameId: string;
  seats: Joined[];
  tv: Screen;
  /** Nobody is about to press, and every phone is as far as the TV. */
  isSettled: () => boolean;
  fromPolls: () => number;
  leave: () => Promise<void>;
};

const joinPatiently = async (code: string, name: string): Promise<Joined> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await joinGame(code, name);
    } catch (error) {
      const isLimit =
        error instanceof SvoyakRequestError && error.status === 429;
      if (!isLimit || attempt === JOIN_TRIES) throw error;
      console.log('join limit reached, waiting 10 s');
      await sleep(JOIN_RETRY_MS);
    }
  }
};

/** Joins the phones; from then on they press by themselves. */
const fillRoom = async (
  joinCode: string,
  openings: Map<string, Opening>
): Promise<Room> => {
  // Names stay taken, and a game may be tested twice
  const run = Math.random().toString(36).slice(2, 5);
  const join = (index: number) =>
    joinPatiently(joinCode, `Test ${index + 1} ${run}`);
  let busy = 0;

  const seats: Joined[] = [];

  const openingOf = (id: string): Opening => {
    const known = openings.get(id);
    if (known) return known;
    const opening: Opening = {
      id,
      mayPress: [],
      presses: [],
      tooSlow: [],
      winner: null,
    };
    openings.set(id, opening);
    return opening;
  };
  /** Whichever screen is first to show an opening knows who may press. */
  const noteOpening = ({ question }: PublicView): Opening | null => {
    if (!question?.openingId) return null;
    const opening = openingOf(question.openingId);
    if (opening.mayPress.length === 0) {
      opening.mayPress = question.mayPress.filter((id) =>
        seats.some(({ seatId }) => seatId === id)
      );
    }
    return opening;
  };

  const first = await join(0);
  const { gameId } = first;
  seats.push(first);
  const tv = await openScreen(gameId, (view) => {
    const receivedAt = performance.now();
    const opening = noteOpening(view);
    const winner = view.question?.winner;
    if (opening && winner && !opening.winner) {
      opening.winner = { ...winner, receivedAt };
    }
  });
  for (let index = 1; index < SEATS; index += 1) seats.push(await join(index));
  // With another project's keys every phone would wait for polls in silence
  await until(
    'hearing the joins: do the Supabase URL and key belong to this server?',
    () => tv.refreshes() > 0
  );

  const press = async (seat: Joined, openingId: string, seenAt: number) => {
    const sentAt = performance.now();
    const reactionMs = Math.round(sentAt - seenAt);
    const sent = { seatId: seat.seatId, reactionMs, sentAt, result: null };
    const { presses } = openingOf(openingId);
    const index = presses.push(sent) - 1;
    try {
      const { result } = await sendPress({
        gameId,
        seat,
        openingId,
        reactionMs,
      });
      presses[index] = { ...sent, result };
    } catch (error) {
      console.log('press without an answer:', String(error));
    }
  };

  const phones = await Promise.all(
    seats.map(async (seat) => {
      let seen: string | null = null;
      let latest: PublicView | null = null;
      const mayPress = (openingId: string) =>
        latest?.question?.openingId === openingId &&
        latest.question.mayPress.includes(seat.seatId);
      return openScreen(gameId, (view) => {
        latest = view;
        const openingId = view.question?.openingId ?? null;
        if (openingId === seen) return;
        seen = openingId;
        if (openingId === null || !mayPress(openingId)) return;
        const seenAt = performance.now();
        const opening = noteOpening(view);
        busy += 1;
        const delay =
          MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
        void sleep(delay)
          // A winner on the phone's screen takes its button away
          .then(() => {
            if (mayPress(openingId)) return press(seat, openingId, seenAt);
            opening?.tooSlow.push(seat.seatId);
          })
          .finally(() => {
            busy -= 1;
          });
      });
    })
  );
  if (tv.view()?.phase === 'lobby') {
    // The button test, as every guest does it
    await Promise.all(
      seats.map((seat) =>
        sendPress({ gameId, seat, openingId: null, reactionMs: 0 })
      )
    );
  }

  return {
    gameId,
    seats,
    tv,
    isSettled: () =>
      busy === 0 &&
      phones.every(
        (phone) =>
          (phone.view()?.version ?? -1) >= (tv.view()?.version ?? Infinity)
      ),
    fromPolls: () =>
      phones.reduce((sum, phone) => sum + phone.fromPolls(), tv.fromPolls()),
    leave: async () => {
      await Promise.all([tv, ...phones].map((screen) => screen.stop()));
    },
  };
};

const playByItself = async (
  openings: Map<string, Opening>,
  target: number,
  cookie: string
): Promise<number> => {
  const headers = { Cookie: cookie };
  let fromPolls = 0;
  while (openings.size < target) {
    const { gameId } = await postSvoyak<{ gameId: string }>(
      '/api/svoyak/games',
      { test: true, tvLanguage: 'en' },
      headers
    );
    const { joinCode } = await svoyakRequest<PublicView>(gamePath(gameId));
    console.log('playing test game', joinCode);
    const room = await fillRoom(joinCode, openings);
    const { tv, seats } = room;

    const act = async (action: HostAction) => {
      const from = tv.view()?.version ?? 0;
      await postSvoyak(gamePath(gameId, '/actions'), { from, action }, headers);
      await until(
        `the TV after ${action.type}`,
        () => (tv.view()?.version ?? 0) > from
      );
    };
    /** Waits until everybody pressed and knows the winner. */
    const playOpening = async () => {
      const id = tv.view()?.question?.openingId;
      if (!id) throw new Error('The buzzer did not open');
      await until('a winner on the TV', () => !!openings.get(id)?.winner);
      await until('all presses answered', () => room.isSettled());
    };

    try {
      await act({ type: 'start', chooser: seats[0].seatId });
      const cells = (tv.view()?.board ?? []).flatMap(({ cells }, theme) =>
        cells.map((_, cell) => ({ theme, cell }))
      );
      // Two openings a cell: a wrong answer opens the buzzer for the others
      for (const cell of cells) {
        if (openings.size >= target) break;
        await act({ type: 'openCell', ...cell });
        await act({ type: 'openBuzzer' });
        await playOpening();
        if (openings.size >= target) break;
        await act({ type: 'judge', correct: false });
        await playOpening();
        await act({ type: 'judge', correct: true });
        await act({ type: 'backToBoard' });
      }
    } finally {
      fromPolls += room.fromPolls();
      // So that nobody can join a test game that was left behind
      await act({ type: 'finish' }).catch((error: unknown) =>
        console.log('the test game was not finished:', String(error))
      );
      await room.leave();
    }
  }
  return fromPolls;
};

/** Presses until enough openings had a winner, the game ends, or Ctrl+C. */
const playAlong = async (
  openings: Map<string, Opening>,
  target: number,
  joinCode: string
): Promise<number> => {
  let isInterrupted = false;
  process.once('SIGINT', () => {
    isInterrupted = true;
  });
  const room = await fillRoom(joinCode, openings);
  console.log(`${SEATS} phones are in; open the buzzer ${target} times`);
  const done = new Set<string>();
  while (
    done.size < target &&
    !isInterrupted &&
    room.tv.view()?.phase !== 'finished'
  ) {
    for (const { id, winner } of openings.values()) {
      if (done.has(id) || !winner || !room.isSettled()) continue;
      done.add(id);
      console.log(`opening ${done.size} of ${target}`);
    }
    await sleep(50);
  }
  const fromPolls = room.fromPolls();
  await room.leave();
  return fromPolls;
};

const main = async (): Promise<number> => {
  const baseUrl = process.env.BASE_URL ?? 'http://localhost:3000';
  const cookie = process.env.HOST_COOKIE;
  const joinCode = process.env.JOIN_CODE;
  if (!!cookie === !!joinCode)
    throw new Error('Set either HOST_COOKIE (local) or JOIN_CODE');
  if (cookie && !isLocal(baseUrl))
    throw new Error('HOST_COOKIE is for a local server only; use JOIN_CODE');
  sendPathsTo(baseUrl);

  const openings = new Map<string, Opening>();
  const target = cookie ? LOCAL_OPENINGS : PRODUCTION_OPENINGS;
  let fromPolls = 0;
  let stoppedBy: unknown = null;
  try {
    fromPolls = cookie
      ? await playByItself(openings, target, cookie)
      : await playAlong(openings, target, joinCode!);
  } catch (error) {
    // Before the first opening there is nothing to report
    if (openings.size === 0) throw error;
    stoppedBy = error;
  }

  // Skipped by the host before anybody pressed
  const played = [...openings.values()].filter(
    ({ presses, winner }) => presses.length > 0 || winner
  );
  const report = reportOn(played, PRESS_WINDOW_MS);
  const ms = (value: number | null) =>
    value === null ? 'none' : `${Math.round(value)} ms`;
  console.log(`openings ${report.openings}, winners ${report.winners}`);
  console.log(
    `first press sent -> winner received: median ${ms(report.medianMs)}, P95 ${ms(report.p95Ms)}, max ${ms(report.maxMs)}`
  );
  console.log(
    `presses sent ${report.sent}, answered ${report.sent - report.lost}, lost ${report.lost}, closed ${report.closed}`
  );
  console.log(
    `late ${report.late}: ${report.lateInTime} of them sent within ${PRESS_WINDOW_MS} ms of the first, ${report.beatenByLate} of those faster than the winner`
  );
  console.log(
    `wrong winner ${report.wrongWinners}, phones that never saw the buzzer open ${report.silent}`
  );
  console.log(`views that came by polling, not by broadcast: ${fromPolls}`);

  const failures = failuresOf(report, {
    expected: target,
    hostIsScript: !!cookie,
  });
  if (stoppedBy) failures.push(String(stoppedBy));
  console.log(failures.length === 0 ? 'PASS' : `FAIL: ${failures.join('; ')}`);
  return failures.length === 0 ? 0 : 1;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(
      `ERROR: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(2);
  }
);
