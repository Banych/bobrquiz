import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StaleActionError,
  SvoyakService,
  withStartScores,
} from '@application/services/svoyak-service';
import { SVOYAK_TEST_PACK } from '@application/services/svoyak-test-pack';
import { toPublicView } from '@application/mappers/svoyak-views';
import { SvoyakError, type SvoyakErrorCode } from '@domain/svoyak/error';
import { packProblems } from '@domain/svoyak/pack';
import { initialState, type HostAction } from '@domain/svoyak/state';
import { makePack } from '../../domain/svoyak/fixtures';
import { InMemorySvoyakRepository } from './in-memory-svoyak-repository';

const HOST = 'host-1';
const OTHER_HOST = 'host-2';

type Player = { seatId: string; token: string };

let repo: InMemorySvoyakRepository;
let service: SvoyakService;
/** Every `wait` the service asked for; `passTime` ends the ones that are due. */
let waits: { ms: number; until: number; end: () => void }[];
let onSaved: ReturnType<typeof vi.fn<() => Promise<void>>>;
let onTested: ReturnType<typeof vi.fn<() => Promise<void>>>;
let gameId: string;

/** Lets everything that isn't waiting for `wait` run to its end. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Moves the clock on, ending each wait at its own moment. */
const passTime = async (ms: number) => {
  const target = repo.clock + ms;
  for (;;) {
    const next = waits
      .filter(({ until }) => until <= target)
      .sort((a, b) => a.until - b.until)[0];
    if (!next) break;
    repo.clock = Math.max(repo.clock, next.until);
    const due = waits.filter(({ until }) => until <= repo.clock);
    waits = waits.filter((wait) => !due.includes(wait));
    due.forEach(({ end }) => end());
    await flush();
  }
  repo.clock = target;
};

const settleReads = () =>
  repo.calls.filter((call) => call === 'readForSettle').length;

const game = async () => {
  const record = await repo.findGame(gameId);
  if (!record) throw new Error('the test game is gone');
  return record;
};

const act = async (action: HostAction) =>
  service.act(gameId, (await game()).version, action);

const join = async (name: string): Promise<Player> => {
  const { joinCode } = await game();
  const { seatId, token } = await service.join(joinCode, name);
  return { seatId, token };
};

const openingId = async () => {
  const id = (await game()).state.question?.opening?.id;
  if (!id) throw new Error('the buzzer is not open');
  return id;
};

/** Starts a press that arrives `ms` after the buzzer opened. */
const pressAt = async (
  player: Player,
  ms: number,
  reactionMs: number,
  through = service
) => {
  const { state } = await game();
  const opening = state.question?.opening;
  if (!opening) throw new Error('the buzzer is not open');
  repo.clock = opening.openedAt + ms;
  const result = through.press({
    gameId,
    ...player,
    openingId: opening.id,
    reactionMs,
    onSaved,
    onTested,
  });
  // A test that expects a refusal looks at it later
  result.catch(() => undefined);
  await flush();
  return { result };
};

/** Misha, Lena, Anya and Oleg; the 100 cell is open and so is the buzzer. */
const openGame = async () => {
  const misha = await join('Миша');
  const lena = await join('Лена');
  const anya = await join('Аня');
  const oleg = await join('Олег');
  await act({ type: 'start', chooser: misha.seatId });
  await act({ type: 'openCell', theme: 0, cell: 0 });
  await act({ type: 'openBuzzer' });
  repo.calls = [];
  repo.saves = [];
  return { misha, lena, anya, oleg };
};

let ids: number;

/** Another one stands for another server process: it shares only the tables. */
const newService = () =>
  new SvoyakService(repo, {
    wait: (ms) =>
      new Promise((end) => waits.push({ ms, until: repo.clock + ms, end })),
    newId: () => `opening-${++ids}`,
    newToken: () => `token-${++ids}`,
    hostIds: [HOST],
  });

beforeEach(async () => {
  repo = new InMemorySvoyakRepository();
  waits = [];
  onSaved = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  onTested = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  ids = 0;
  service = newService();
  ({ gameId } = await service.createTestGame(HOST, 'en'));
});

describe('press', () => {
  it('names one winner for three presses at once', async () => {
    const { misha, lena, anya } = await openGame();

    const first = await pressAt(misha, 500, 430);
    const second = await pressAt(lena, 670, 580);
    const third = await pressAt(anya, 750, 310);
    // The first presser settles; the others give it 250 ms more
    expect(waits.map(({ ms }) => ms)).toEqual([450, 530, 450]);
    await passTime(200);
    expect(settleReads()).toBe(1);
    await passTime(250);

    expect(await first.result).toEqual({
      result: 'lost',
      winnerName: 'Аня',
      behindMs: 120,
    });
    expect(await second.result).toEqual({
      result: 'lost',
      winnerName: 'Аня',
      behindMs: 270,
    });
    expect(await third.result).toEqual({ result: 'won' });
    const { presses } = await repo.listPresses(await openingId());
    expect(presses).toHaveLength(3);
    expect(repo.saves).toEqual([true]);
    expect(settleReads()).toBe(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('stores the press as its second statement', async () => {
    const { misha } = await openGame();
    const current = await openingId();
    repo.calls = [];

    void service.press({
      gameId,
      ...misha,
      openingId: current,
      reactionMs: 300,
      onSaved,
      onTested,
    });
    await flush();

    expect(repo.calls.slice(0, 2)).toEqual(['readForPress', 'addPress']);
  });

  it('clamps the reaction to the time the buzzer was open', async () => {
    const { misha, lena } = await openGame();
    await pressAt(misha, 500, 9000);
    await pressAt(lena, 510, 3);

    const { presses } = await repo.listPresses(await openingId());
    expect(presses.map(({ reactionMs }) => reactionMs)).toEqual([500, 80]);
  });

  describe('in the lobby', () => {
    const testPress = (player: Player) =>
      service.press({
        gameId,
        ...player,
        openingId: null,
        reactionMs: 0,
        onSaved,
        onTested,
      });

    it('lights the seat, and tells it once', async () => {
      const misha = await join('Миша');

      expect(await testPress(misha)).toEqual({ result: 'tested' });
      expect((await repo.listSeats(gameId))[0].tested).toBe(true);
      expect(onTested).toHaveBeenCalledTimes(1);

      expect(await testPress(misha)).toEqual({ result: 'tested' });
      expect(onTested).toHaveBeenCalledTimes(1);
      expect(onSaved).not.toHaveBeenCalled();
    });

    it('tells it once for two presses at the same moment', async () => {
      const misha = await join('Миша');

      const results = await Promise.all([testPress(misha), testPress(misha)]);

      expect(results).toEqual([{ result: 'tested' }, { result: 'tested' }]);
      expect(onTested).toHaveBeenCalledTimes(1);
    });

    it('returns its result when onTested fails', async () => {
      const log = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const misha = await join('Миша');
      const failure = new Error('no broadcast');
      onTested.mockRejectedValue(failure);

      expect(await testPress(misha)).toEqual({ result: 'tested' });
      expect(log).toHaveBeenCalledWith(expect.any(String), failure);
      log.mockRestore();
    });
  });

  it('refuses a wrong token and stores nothing', async () => {
    const { misha, lena } = await openGame();
    const current = await openingId();

    const { result } = await pressAt({ ...misha, token: lena.token }, 500, 300);

    await expect(result).rejects.toThrow('Seat not found');
    expect((await repo.listPresses(current)).presses).toEqual([]);
  });

  it('is closed for an old opening and for no opening', async () => {
    const { misha } = await openGame();
    const input = { gameId, ...misha, reactionMs: 300, onSaved, onTested };

    const old = await service.press({ ...input, openingId: 'opening-old' });
    const none = await service.press({ ...input, openingId: null });
    await act({ type: 'nobodyKnows' });
    const revealed = await service.press({ ...input, openingId: null });

    expect([old, none, revealed]).toEqual([
      { result: 'closed' },
      { result: 'closed' },
      { result: 'closed' },
    ]);
    expect(repo.calls).not.toContain('addPress');
  });

  it('is closed for a seat that already answered this question', async () => {
    const { misha } = await openGame();
    await pressAt(misha, 500, 300);
    await passTime(450);
    await act({ type: 'judge', correct: false });

    const { result } = await pressAt(misha, 500, 300);

    expect(await result).toEqual({ result: 'closed' });
  });

  it('answers a repeated press of the winner with the same result', async () => {
    const { misha } = await openGame();
    const first = await pressAt(misha, 500, 300);
    await passTime(450);

    const again = await pressAt(misha, 1000, 200);

    expect(await first.result).toEqual({ result: 'won' });
    expect(await again.result).toEqual({ result: 'won' });
    const { presses } = await repo.listPresses(await openingId());
    expect(presses.map(({ reactionMs }) => reactionMs)).toEqual([300]);
  });

  it('keeps a press that comes after the winner, as late, without waiting', async () => {
    const { misha, oleg } = await openGame();
    await pressAt(misha, 500, 430);
    await passTime(450);

    const { result } = await pressAt(oleg, 960, 350);

    expect(await result).toEqual({ result: 'late' });
    expect(waits).toEqual([]);
    const loaded = await service.load(gameId);
    expect(loaded.presses).toHaveLength(2);
    expect(loaded.game.state.question?.winner?.seatId).toBe(misha.seatId);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('is closed when the host taps "Nobody knows" during the window', async () => {
    const { misha } = await openGame();
    const { result } = await pressAt(misha, 500, 430);
    await act({ type: 'nobodyKnows' });
    repo.saves = [];
    await passTime(450);

    expect(await result).toEqual({ result: 'closed' });
    expect(repo.saves).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('gives the question to the next best when the best seat was removed', async () => {
    const { misha, anya } = await openGame();
    const first = await pressAt(misha, 500, 430);
    const best = await pressAt(anya, 600, 310);
    await act({ type: 'removeSeat', seatId: anya.seatId });
    await passTime(600);

    expect(await first.result).toEqual({ result: 'won' });
    expect(await best.result).toEqual({ result: 'closed' });
  });

  it('measures the window from the first press that still counts', async () => {
    const { misha, lena, anya } = await openGame();
    const removed = await pressAt(misha, 500, 430);
    const second = await pressAt(lena, 700, 400);
    await act({ type: 'removeSeat', seatId: misha.seatId });
    repo.saves = [];
    await passTime(250);
    // Misha's 450 ms are over, Lena's are not
    expect(repo.saves).toEqual([]);
    const third = await pressAt(anya, 1050, 310);
    await passTime(350);

    expect(await removed.result).toEqual({ result: 'closed' });
    expect(await third.result).toEqual({ result: 'won' });
    expect(await second.result).toMatchObject({ result: 'lost' });
  });

  it('tries again when a host action is saved in between', async () => {
    const { misha, lena } = await openGame();
    const { result } = await pressAt(misha, 500, 430);
    repo.beforeSave = async () => {
      repo.beforeSave = null;
      await act({ type: 'setScore', seatId: lena.seatId, score: 700 });
    };
    await passTime(450);

    expect(await result).toEqual({ result: 'won' });
    expect((await game()).state.scores[lena.seatId]).toBe(700);
    expect(repo.saves).toEqual([true, false, true]);
  });

  it('leaves the reading to the first press for 250 ms', async () => {
    const { misha, lena, anya } = await openGame();
    await pressAt(misha, 500, 430);
    await pressAt(lena, 510, 400);
    await pressAt(anya, 520, 390);
    repo.calls = [];

    await passTime(429);
    expect(repo.calls).toEqual([]);
    await passTime(1);
    // One read and one save; the rest is only for Misha's reply
    expect(repo.calls).toEqual(['readForSettle', 'saveState']);
    expect(onSaved).toHaveBeenCalledTimes(1);
    repo.calls = [];
    await passTime(249);
    expect(repo.calls).toEqual([]);
    await passTime(1);
    // Lena and Anya share one read
    expect(repo.calls).toEqual(['readForSettle']);
  });

  it('still names the winner when the first function died', async () => {
    const { misha, lena, anya } = await openGame();
    await pressAt(misha, 500, 430);
    waits = [];
    const second = await pressAt(lena, 510, 400);
    const third = await pressAt(anya, 520, 390);

    await passTime(680);

    expect(await second.result).toMatchObject({ result: 'lost' });
    expect(await third.result).toEqual({ result: 'won' });
    expect(repo.saves).toEqual([true]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('saves one winner from two processes at the same moment', async () => {
    const { misha, lena, anya } = await openGame();
    await pressAt(misha, 500, 430);
    waits = [];
    const second = await pressAt(lena, 510, 400);
    const third = await pressAt(anya, 520, 390, newService());

    await passTime(680);

    expect(await second.result).toMatchObject({ result: 'lost' });
    expect(await third.result).toEqual({ result: 'won' });
    expect(repo.saves).toEqual([true, false]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('calls onSaved before reading anything for the reply', async () => {
    const { misha, lena } = await openGame();
    onSaved.mockImplementation(async () => {
      repo.calls.push('onSaved');
    });
    const first = await pressAt(misha, 500, 430);
    await pressAt(lena, 510, 300);
    repo.calls = [];

    await passTime(440);

    expect(repo.calls.slice(0, 3)).toEqual([
      'readForSettle',
      'saveState',
      'onSaved',
    ]);
    expect(await first.result).toMatchObject({ winnerName: 'Лена' });
  });

  it('returns its result when onSaved fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { misha } = await openGame();
    const failure = new Error('no broadcast');
    onSaved.mockRejectedValue(failure);
    const { result } = await pressAt(misha, 500, 430);
    await passTime(450);

    expect(await result).toEqual({ result: 'won' });
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
    log.mockRestore();
  });

  it('starts afresh after a settle that failed', async () => {
    const { misha } = await openGame();
    const { result } = await pressAt(misha, 500, 430);
    repo.afterSettleRead = async () => {
      repo.afterSettleRead = null;
      throw new Error('connection lost');
    };
    await passTime(450);
    await expect(result).rejects.toThrow('connection lost');

    const again = await pressAt(misha, 1000, 430);
    expect(await again.result).toEqual({ result: 'won' });
  });

  it('a settle that hangs blocks neither load nor the next opening', async () => {
    const { misha, lena } = await openGame();
    await pressAt(misha, 500, 430);
    repo.afterSettleRead = () => {
      repo.afterSettleRead = null;
      return new Promise(() => undefined);
    };
    await passTime(450);

    expect((await service.load(gameId)).settled).toBe(true);
    await act({ type: 'judge', correct: false });
    const { result } = await pressAt(lena, 500, 300);
    await passTime(450);

    expect(await result).toEqual({ result: 'won' });
  });

  describe('that joined a settle which had not read it yet', () => {
    /** Holds the next settle between its read and its result. */
    const holdSettle = () => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      repo.afterSettleRead = () => {
        repo.afterSettleRead = null;
        return held;
      };
      return () => {
        release();
        return flush();
      };
    };

    it('is still compared with the winner', async () => {
      const { misha, anya } = await openGame();
      await pressAt(misha, 500, 430);
      const release = holdSettle();
      await passTime(450);
      const { result } = await pressAt(anya, 960, 310);
      await passTime(250);
      await release();

      expect(await result).toEqual({ result: 'late' });
    });

    it('settles again when that one found nobody', async () => {
      const { misha, anya } = await openGame();
      await pressAt(misha, 500, 430);
      await act({ type: 'removeSeat', seatId: misha.seatId });
      const release = holdSettle();
      await passTime(450);
      const { result } = await pressAt(anya, 960, 310);
      await passTime(450);
      await release();

      expect(await result).toEqual({ result: 'won' });
    });
  });

  it('gives up after five refused saves; the next load names the winner', async () => {
    const { misha } = await openGame();
    const { result } = await pressAt(misha, 500, 430);
    const bump = async () => {
      const { version, state } = await game();
      repo.beforeSave = null;
      await repo.saveState({ gameId, from: version, state });
      repo.beforeSave = bump;
    };
    repo.beforeSave = bump;
    await passTime(450);

    await expect(result).rejects.toThrow('busy');
    expect(repo.saves.filter((saved) => !saved)).toHaveLength(5);
    repo.beforeSave = null;
    const loaded = await service.load(gameId);
    expect(loaded.settled).toBe(true);
  });
});

describe('load', () => {
  it('names the winner when the function that waited has died', async () => {
    const { misha, lena } = await openGame();
    await pressAt(lena, 500, 430);
    await pressAt(misha, 600, 300);
    const { version } = await game();

    repo.clock += 301;
    const early = await service.load(gameId);
    expect(early.settled).toBe(false);
    expect(early.game.state.question?.winner).toBeNull();

    repo.clock += 50;
    const loaded = await service.load(gameId);
    expect(loaded.settled).toBe(true);
    expect(loaded.game.state.question?.winner?.seatId).toBe(misha.seatId);
    expect(loaded.game.version).toBe(version + 1);
    expect(loaded.game.state).toEqual((await game()).state);
    expect(loaded.seats.map(({ name }) => name)).toEqual([
      'Миша',
      'Лена',
      'Аня',
      'Олег',
    ]);
    expect(loaded.presses).toHaveLength(2);
    expect((await service.load(gameId)).settled).toBe(false);
  });

  it('throws for a missing game', async () => {
    await expect(service.load('nope')).rejects.toThrow('Game not found');
  });
});

describe('an answer from everybody', () => {
  /** The pack rule refuses such a cell for now, so it is changed in the game. */
  const openWriting = async () => {
    const players = await openGame();
    await act({ type: 'nobodyKnows' });
    await act({ type: 'backToBoard' });
    const { state, version, content } = await game();
    Object.assign(content.rounds[0].themes[0].cells[1], {
      type: 'all',
      price: 200,
      answer: 'Плотина',
    });
    await repo.saveState({ gameId, from: version, state, content });
    await act({ type: 'openCell', theme: 0, cell: 1 });
    await act({ type: 'showQuestion' });
    await act({ type: 'openWriting' });
    return players;
  };
  const askId = async () =>
    (await game()).state.question?.writing?.askId ?? 'none';
  const type = async (player: Player, answer: string, ask?: string) =>
    service.writeAnswer({
      gameId,
      ...player,
      askId: ask ?? (await askId()),
      answer,
    });
  const own = ({ seatId, token }: Player) =>
    service.ownAnswer(gameId, seatId, token);

  it('keeps the last text of each phone, and gives it back to that phone', async () => {
    const { misha, lena } = await openWriting();
    const { version } = await game();
    expect(await type(misha, 'Пло')).toEqual({ result: 'saved' });
    await type(misha, 'Плотина');
    await type(lena, 'Хатка');
    const ask = await askId();
    expect(await own(misha)).toEqual({ askId: ask, answer: 'Плотина' });
    expect(await own(lena)).toEqual({ askId: ask, answer: 'Хатка' });
    // Typing must not make a tap of the host stale
    expect((await game()).version).toBe(version);
  });

  it('has nothing to give back before anybody was asked, or typed', async () => {
    const early = await join('Ранний');
    expect(await own(early)).toEqual({ askId: null, answer: '' });
    const { misha } = await openWriting();
    expect(await own(misha)).toEqual({ askId: await askId(), answer: '' });
  });

  it('takes no text once closed, for another ask, or from a removed player', async () => {
    const { misha, lena } = await openWriting();
    await type(misha, 'Плотина');
    expect(await type(misha, 'x', 'another')).toEqual({ result: 'closed' });
    await act({ type: 'removeSeat', seatId: lena.seatId });
    expect(await type(lena, 'x')).toEqual({ result: 'closed' });
    await act({ type: 'closeWriting' });
    expect(await type(misha, 'x')).toEqual({ result: 'closed' });
    expect((await own(misha)).answer).toBe('Плотина');
  });

  it('lets a late guest type too', async () => {
    await openWriting();
    const late = await join('Поздний');
    expect(await type(late, 'Плотина')).toEqual({ result: 'saved' });
  });

  it('needs the token of the seat', async () => {
    const { misha, lena } = await openWriting();
    const stolen = { seatId: misha.seatId, token: lena.token };
    await expect(type(stolen, 'x')).rejects.toThrow('Seat not found');
    await expect(own(stolen)).rejects.toThrow('Seat not found');
  });

  it('confirms what was typed; an undo brings the choice, then the writing back', async () => {
    const { misha, lena } = await openWriting();
    await type(misha, 'Плотина');
    await type(lena, 'Хатка');
    await act({ type: 'closeWriting' });
    const before = (await game()).state;
    await act({ type: 'confirmWriting', correct: [misha.seatId] });
    const { state } = await game();
    expect(state.scores[misha.seatId]).toBe(200);
    expect(state.scores[lena.seatId]).toBe(0);
    expect(state.question?.written?.slice(0, 2)).toEqual([
      { seatId: misha.seatId, answer: 'Плотина', correct: true },
      { seatId: lena.seatId, answer: 'Хатка', correct: false },
    ]);

    await service.undo(gameId, (await game()).version);
    expect((await game()).state).toEqual(before);
    await service.undo(gameId, (await game()).version);
    expect(await type(lena, 'Плотина')).toEqual({ result: 'saved' });
    expect((await own(misha)).answer).toBe('Плотина');
  });

  it('load reads the answers only while they are needed', async () => {
    const { misha } = await openWriting();
    await type(misha, 'Плотина');
    const entry = { seatId: misha.seatId, answer: 'Плотина' };
    expect((await service.load(gameId)).entries).toEqual([entry]);
    await act({ type: 'closeWriting' });
    expect((await service.load(gameId)).entries).toEqual([entry]);
    await act({ type: 'confirmWriting', correct: [] });
    repo.calls = [];
    expect((await service.load(gameId)).entries).toEqual([]);
    expect(repo.calls).not.toContain('listEntries');
  });
});

describe('the slower last winner', () => {
  /** Misha was right about the first cell; the buzzer of the second is open. */
  const afterMisha = async (on: boolean) => {
    const players = await openGame();
    await act({ type: 'setSlowLastWinner', on });
    await pressAt(players.misha, 500, 300);
    await passTime(450);
    await act({ type: 'judge', correct: true });
    await act({ type: 'backToBoard' });
    await act({ type: 'openCell', theme: 0, cell: 1 });
    await act({ type: 'openBuzzer' });
    return players;
  };
  const stored = async () => {
    const { presses } = await repo.listPresses(await openingId());
    return presses.map(({ reactionMs }) => reactionMs);
  };

  it('counts 300 ms as 500, so 450 wins, and the gap agrees', async () => {
    const { misha, lena } = await afterMisha(true);
    const first = await pressAt(misha, 400, 300);
    const second = await pressAt(lena, 550, 450);
    expect(await stored()).toEqual([500, 450]);
    await passTime(700);

    expect(await second.result).toEqual({ result: 'won' });
    expect(await first.result).toEqual({
      result: 'lost',
      winnerName: 'Лена',
      behindMs: 50,
    });
  });

  it('is added after the clamp', async () => {
    const { misha } = await afterMisha(true);
    await pressAt(misha, 320, 300);
    expect(await stored()).toEqual([500]);
  });

  it('adds nothing while the switch is off', async () => {
    const { misha, lena } = await afterMisha(false);
    const first = await pressAt(misha, 400, 300);
    await pressAt(lena, 550, 450);
    expect(await stored()).toEqual([300, 450]);
    await passTime(700);
    expect(await first.result).toEqual({ result: 'won' });
  });

  it('is switched in the newest state', async () => {
    const { misha } = await afterMisha(false);
    const { version } = await game();
    await service.act(gameId, version - 1, {
      type: 'setSlowLastWinner',
      on: true,
    });
    expect((await game()).state.slowLastWinner).toBe(true);
    await pressAt(misha, 400, 300);
    expect(await stored()).toEqual([500]);
  });
});

describe('the warm-up', () => {
  it('names a real winner for nothing, and the game starts after it', async () => {
    const misha = await join('Миша');
    await act({ type: 'warmUp' });
    await act({ type: 'openBuzzer' });
    const { result } = await pressAt(misha, 500, 300);
    await passTime(450);
    expect(await result).toEqual({ result: 'won' });
    await act({ type: 'judge', correct: true });
    await act({ type: 'backToBoard' });
    expect((await game()).state).toEqual(initialState);
    await act({ type: 'start', chooser: misha.seatId });
    expect((await game()).state.scores).toEqual({ [misha.seatId]: 0 });
  });

  it('who joins during it starts with 0, whatever the host set', async () => {
    const misha = await join('Миша');
    await act({ type: 'setScore', seatId: misha.seatId, score: -500 });
    await act({ type: 'warmUp' });
    const late = await join('Поздний');
    const seats = await repo.listSeats(gameId);
    expect(seats.find(({ id }) => id === late.seatId)?.startScore).toBe(0);
  });
});

describe('act', () => {
  const misha300 = async () => {
    const players = await openGame();
    await pressAt(players.misha, 500, 300);
    await passTime(450);
    return players;
  };

  it('counts a double tap once', async () => {
    const { misha } = await misha300();
    const { version } = await game();
    const judge = { type: 'judge', correct: true } as const;

    const taps = await Promise.allSettled([
      service.act(gameId, version, judge),
      service.act(gameId, version, judge),
    ]);
    const third = service.act(gameId, version, judge);

    expect(taps[0].status).toBe('fulfilled');
    expect(taps[1]).toMatchObject({ reason: expect.any(StaleActionError) });
    await expect(third).rejects.toBeInstanceOf(StaleActionError);
    expect((await game()).state.scores[misha.seatId]).toBe(100);
  });

  it('applies setScore, setChooser, removeSeat and setTvLanguage to the newest state', async () => {
    const { misha, lena, anya } = await misha300();
    const { version } = await game();
    const stale = version - 1;

    await service.act(gameId, stale, {
      type: 'setScore',
      seatId: lena.seatId,
      score: 250,
    });
    await service.act(gameId, stale, {
      type: 'setChooser',
      seatId: lena.seatId,
    });
    await service.act(gameId, stale, {
      type: 'removeSeat',
      seatId: anya.seatId,
    });
    await service.act(gameId, stale, { type: 'setTvLanguage', language: 'ru' });

    const { state } = await game();
    expect(state.tvLanguage).toBe('ru');
    expect(state.scores[lena.seatId]).toBe(250);
    expect(state.chooser).toBe(lena.seatId);
    expect(state.removed).toEqual([anya.seatId]);
    expect(state.question?.winner?.seatId).toBe(misha.seatId);
  });

  it('keeps nothing for undo when nothing changes', async () => {
    const { misha, lena } = await openGame();
    const setScore = {
      type: 'setScore',
      seatId: lena.seatId,
      score: 250,
    } as const;
    await act(setScore);
    const { version } = await game();

    await act(setScore);
    await act({ type: 'setChooser', seatId: misha.seatId });
    await act({ type: 'setScore', seatId: misha.seatId, score: 0 });

    expect((await game()).version).toBe(version);
    await service.undo(gameId, version);
    expect(Object.values((await game()).state.scores)).toEqual([0, 0, 0, 0]);
  });

  it('saves setScore although a winner is saved in the same moment', async () => {
    const { misha, lena } = await openGame();
    await pressAt(misha, 500, 300);
    repo.clock += 450;
    repo.beforeSave = async () => {
      repo.beforeSave = null;
      await passTime(0);
    };

    await act({ type: 'setScore', seatId: lena.seatId, score: 250 });

    const { state } = await game();
    expect(state.scores[lena.seatId]).toBe(250);
    expect(state.question?.winner?.seatId).toBe(misha.seatId);
  });

  it('refuses an action that moves the game on when it is out of date', async () => {
    await misha300();
    const { version } = await game();

    await expect(
      service.act(gameId, version - 1, { type: 'judge', correct: true })
    ).rejects.toBeInstanceOf(StaleActionError);
    expect((await game()).version).toBe(version);
  });

  it('throws for a missing game', async () => {
    await expect(service.act('nope', 0, { type: 'finish' })).rejects.toThrow(
      'Game not found'
    );
  });
});

describe('a leaking price', () => {
  it('is what is left when a phone that was loaded again presses', async () => {
    const misha = await join('Миша');
    await join('Лена');
    await act({ type: 'start', chooser: misha.seatId });
    const { state, version, content } = await game();
    Object.assign(content.rounds[0].themes[0].cells[0], {
      type: 'melt',
      price: 500,
    });
    await repo.saveState({ gameId, from: version, state, content });
    await act({ type: 'openCell', theme: 0, cell: 0 });
    await act({ type: 'showQuestion' });
    await act({ type: 'openBuzzer' });
    const { result } = await pressAt(misha, 20_000, 300);
    await passTime(450);
    expect(await result).toEqual({ result: 'won' });
    expect((await game()).state.question).toMatchObject({
      price: 200,
      winner: { seatId: misha.seatId, reactionMs: 300 },
    });
  });
});

describe('a clip in a game', () => {
  /** On the board, with a clip in the 100 cell. */
  const startWithClip = async () => {
    const misha = await join('Миша');
    await join('Лена');
    await act({ type: 'start', chooser: misha.seatId });
    const { state, version, content } = await game();
    content.rounds[0].themes[0].cells[0].clip = { id: 'clip-1' };
    await repo.saveState({ gameId, from: version, state, content });
    const board = (await game()).state;
    await act({ type: 'openCell', theme: 0, cell: 0 });
    return { misha, board };
  };
  const question = async () => (await game()).state.question;
  const startId = async () => (await question())?.clip?.startId ?? '';

  it('opens the buzzer once, whatever version the TV has seen', async () => {
    await startWithClip();
    const { version } = await game();
    const report = { type: 'clipStarted', startId: await startId() } as const;
    await service.act(gameId, version - 1, report);
    const opened = await game();
    expect(opened.state.question?.opening).not.toBeNull();

    await service.act(gameId, version - 1, report);
    expect(await game()).toEqual(opened);
  });

  it('is paused in the newest state, when a winner was just found', async () => {
    const { misha } = await startWithClip();
    await act({ type: 'clipStarted', startId: await startId() });
    const { version } = await game();
    await pressAt(misha, 500, 300);
    await passTime(450);
    await service.act(gameId, version, { type: 'pauseClip' });
    expect(await question()).toMatchObject({
      clip: { playing: false },
      winner: { seatId: misha.seatId },
    });
  });

  it('one undo after everything the clip did returns to the board', async () => {
    const { board } = await startWithClip();
    await act({ type: 'clipStarted', startId: await startId() });
    await act({ type: 'pauseClip' });
    await act({ type: 'playClip' });
    await act({ type: 'restartClip' });
    await service.undo(gameId, (await game()).version);
    expect((await game()).state).toEqual(board);
  });
});

describe('undo', () => {
  it('takes back a wrong judgement, then the opening', async () => {
    const { misha } = await openGame();
    await pressAt(misha, 500, 300);
    await passTime(450);
    const judged = await game();
    await act({ type: 'judge', correct: false });
    expect((await game()).state.scores[misha.seatId]).toBe(-100);

    await service.undo(gameId, (await game()).version);
    const back = await game();
    expect(back.state).toEqual(judged.state);
    expect(back.state.question?.winner?.seatId).toBe(misha.seatId);
    expect(back.version).toBeGreaterThan(judged.version + 1);

    await service.undo(gameId, back.version);
    const { state } = await game();
    expect(state.phase).toBe('question');
    expect(state.question).toMatchObject({ opening: null, winner: null });
  });

  it.each(['setScore', 'setChooser'] as const)(
    'taking back %s keeps the winner that was found after it',
    async (type) => {
      const { misha, lena } = await openGame();
      await act(
        type === 'setScore'
          ? { type, seatId: lena.seatId, score: 250 }
          : { type, seatId: lena.seatId }
      );
      await pressAt(misha, 500, 300);
      await passTime(450);
      const found = (await game()).state.question?.winner;
      expect(found?.seatId).toBe(misha.seatId);

      await service.undo(gameId, (await game()).version);

      const { state } = await game();
      expect(state.question?.winner).toEqual(found);
      expect(Object.values(state.scores)).toEqual([0, 0, 0, 0]);
      expect(state.chooser).toBe(misha.seatId);
      await act({ type: 'judge', correct: true });
    }
  );

  it('names nobody while the window of the restored opening is running', async () => {
    const { misha, lena } = await openGame();
    const { result } = await pressAt(misha, 500, 300);
    await act({ type: 'setScore', seatId: lena.seatId, score: 250 });

    await service.undo(gameId, (await game()).version);
    expect((await game()).state.question?.winner).toBeNull();

    await passTime(450);
    expect(await result).toEqual({ result: 'won' });
  });

  it('succeeds when the settle after it fails, and logs that', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { misha } = await openGame();
    await act({ type: 'setScore', seatId: misha.seatId, score: 250 });
    const failure = new Error('connection lost');
    repo.afterSettleRead = async () => {
      repo.afterSettleRead = null;
      throw failure;
    };

    await expect(
      service.undo(gameId, (await game()).version)
    ).resolves.toBeUndefined();

    expect(Object.values((await game()).state.scores)).toEqual([0, 0, 0, 0]);
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
    log.mockRestore();
  });

  it('refuses when nothing is kept, and when out of date', async () => {
    await expect(service.undo(gameId, 0)).rejects.toThrow('Nothing to undo');

    await openGame();
    const { version } = await game();
    await expect(service.undo(gameId, version - 1)).rejects.toBeInstanceOf(
      StaleActionError
    );
    expect((await game()).version).toBe(version);
  });
});

describe('join', () => {
  it('refuses a name that differs only by case and spaces', async () => {
    await join('Аня');
    await expect(join(' аня ')).rejects.toThrow('That name is taken');
  });

  it('takes 30 seats', async () => {
    for (let n = 1; n <= 30; n += 1) await join(`Player ${n}`);
    await expect(join('Player 31')).rejects.toThrow('This game is full');
  });

  it('has room again when the host removes a seat, up to 100 joins', async () => {
    const seats: Player[] = [];
    for (let n = 1; n <= 30; n += 1) seats.push(await join(`Player ${n}`));
    for (let n = 31; n <= 100; n += 1) {
      const { seatId } = seats[n - 31];
      await act({ type: 'removeSeat', seatId });
      seats.push(await join(`Player ${n}`));
    }

    await act({ type: 'removeSeat', seatId: seats[99].seatId });
    await expect(join('Player 101')).rejects.toThrow('This game is full');
  });

  it.each([
    ['Миша', 'Ми\u{200b}ша'],
    ['Миша', 'Миша\u{2060}'],
    ['Max', '\u{ff2d}ax'],
  ])('refuses a name that looks the same: %j, %j', async (name, twin) => {
    await join(name);
    await expect(join(twin)).rejects.toThrow('That name is taken');
  });

  it('refuses a finished game and an unknown code', async () => {
    const { misha } = await openGame();
    expect(misha.seatId).toBeTruthy();
    await act({ type: 'finish' });

    await expect(join('Поздний')).rejects.toThrow('This game is over');
    await expect(service.join('????', 'Аня')).rejects.toThrow('Game not found');
  });

  it('accepts the code in small letters', async () => {
    const { joinCode } = await game();
    const joined = await service.join(` ${joinCode.toLowerCase()} `, 'Аня');
    expect(joined.gameId).toBe(gameId);
  });

  it('stores the token only as its SHA-256, and the name trimmed', async () => {
    const { token } = await join(' Аня ');
    const [seat] = await repo.listSeats(gameId);

    expect(seat.tokenHash).toBe(
      createHash('sha256').update(token).digest('hex')
    );
    expect(seat.name).toBe('Аня');
    expect(JSON.stringify(seat)).not.toContain(token);
  });
});

const scoresOf = async () => {
  const { game: record, seats } = await service.load(gameId);
  return Object.fromEntries(
    toPublicView(record, seats).seats.map(({ name, score }) => [name, score])
  );
};

const setScore = (seatId: string, score: number) =>
  act({ type: 'setScore', seatId, score });

/** Everybody has 300 and the buzzer is open. */
const openGameAt300 = async () => {
  const players = await openGame();
  for (const { seatId } of Object.values(players)) await setScore(seatId, 300);
  return players;
};

describe('a late arrival', () => {
  it('starts with 0 in the lobby, whatever the host set there', async () => {
    const misha = await join('Миша');
    await setScore(misha.seatId, 500);
    await join('Лена');
    expect(await scoresOf()).toEqual({ Миша: 500, Лена: 0 });
  });

  it('starts with the lowest score, below 0 too, and is no news for a tap', async () => {
    const { misha } = await openGame();
    await setScore(misha.seatId, -100);
    const { version } = await game();

    await join('Поздний');

    expect((await game()).version).toBe(version);
    expect(await scoresOf()).toMatchObject({ Миша: -100, Поздний: -100 });
    await service.act(gameId, version, { type: 'nobodyKnows' });
  });

  it('two in a row both get the lowest, without the removed seats', async () => {
    const { lena, oleg } = await openGameAt300();
    await setScore(lena.seatId, 400);
    await setScore(oleg.seatId, 100);
    await act({ type: 'removeSeat', seatId: oleg.seatId });

    await join('Первый');
    await join('Второй');

    expect(await scoresOf()).toMatchObject({ Первый: 300, Второй: 300 });
  });

  it('keeps the score after an undo to before the join, and may play', async () => {
    await openGameAt300();
    await act({ type: 'nobodyKnows' });
    const late = await join('Поздний');

    await service.undo(gameId, (await game()).version);

    expect(await scoresOf()).toMatchObject({ Поздний: 300 });
    const { result } = await pressAt(late, 500, 300);
    await passTime(450);
    expect(await result).toEqual({ result: 'won' });
    await act({ type: 'judge', correct: true });
    expect(await scoresOf()).toMatchObject({ Поздний: 400 });
  });

  it('starts with 0 like everybody after an undo to the lobby', async () => {
    const misha = await join('Миша');
    await act({ type: 'start', chooser: misha.seatId });
    await setScore(misha.seatId, -500);
    await join('Поздний');
    // The score, then the start
    await service.undo(gameId, (await game()).version);
    await service.undo(gameId, (await game()).version);
    expect((await game()).state.phase).toBe('lobby');
    expect(await scoresOf()).toEqual({ Миша: 0, Поздний: 0 });

    await act({ type: 'start', chooser: misha.seatId });
    expect(await scoresOf()).toEqual({ Миша: 0, Поздний: 0 });
  });

  it('setting the score it already has saves nothing', async () => {
    await openGameAt300();
    const late = await join('Поздний');
    const { version } = await game();

    await setScore(late.seatId, 300);
    expect((await game()).version).toBe(version);
    await setScore(late.seatId, 0);
    expect(await scoresOf()).toMatchObject({ Поздний: 0 });
  });

  it('withStartScores returns the same state when nothing is missing', async () => {
    await join('Миша');
    const seats = await repo.listSeats(gameId);
    const board = { ...initialState, phase: 'board' as const };
    expect(withStartScores(board, seats)).toBe(board);
    const [seat] = seats;
    const late = [{ ...seat, startScore: 200 }];
    expect(withStartScores(initialState, late)).toBe(initialState);
    const filled = withStartScores(board, late);
    expect(filled.scores).toEqual({ [seat.id]: 200 });
    expect(withStartScores(filled, late)).toBe(filled);
  });
});

describe('moving a seat to another phone', () => {
  const setMove = (player: Player, open: boolean) =>
    service.setSeatMove(gameId, player.seatId, open);
  const check = (player: Player) =>
    service.assertSeat(gameId, player.seatId, player.token);

  it('keeps the seat and its score, once, and ends the old phone', async () => {
    const { misha } = await openGame();
    await setScore(misha.seatId, 700);
    await setMove(misha, true);
    expect((await check(misha)).moveOpen).toBe(true);

    const moved = await join(' миша ');

    expect(moved.seatId).toBe(misha.seatId);
    expect(moved.token).not.toBe(misha.token);
    expect((await check(moved)).moveOpen).toBe(false);
    await expect(check(misha)).rejects.toThrow('Seat not found');
    expect(await scoresOf()).toMatchObject({ Миша: 700 });
    await expect(join('Миша')).rejects.toThrow('That name is taken');
  });

  it('asks the new phone to test its button', async () => {
    const misha = await join('Миша');
    await repo.markTested(misha.seatId);
    expect((await check(misha)).tested).toBe(true);
    await setMove(misha, true);
    expect((await check(await join('Миша'))).tested).toBe(false);
  });

  it('gives the seat to one of two phones', async () => {
    const misha = await join('Миша');
    await setMove(misha, true);
    const results = await Promise.allSettled([join('Миша'), join('Миша')]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it('can be called off', async () => {
    const misha = await join('Миша');
    await setMove(misha, true);
    await setMove(misha, false);
    await expect(join('Миша')).rejects.toThrow('That name is taken');
    await check(misha);
  });

  it('works in a full game', async () => {
    const first = await join('Player 1');
    for (let n = 2; n <= 30; n += 1) await join(`Player ${n}`);
    await setMove(first, true);
    expect((await join('Player 1')).seatId).toBe(first.seatId);
  });

  it('does not bring back a removed seat', async () => {
    const { misha } = await openGame();
    await setMove(misha, true);
    await act({ type: 'removeSeat', seatId: misha.seatId });
    await expect(join('Миша')).rejects.toThrow('That name is taken');
    await expect(setMove(misha, true)).rejects.toThrow('Seat not found');
  });

  it('undoing the removal brings the seat and its phone back', async () => {
    const { misha } = await openGame();
    await act({ type: 'removeSeat', seatId: misha.seatId });
    await service.undo(gameId, (await game()).version);
    await check(misha);
    expect((await game()).state.removed).toEqual([]);
  });
});

describe('renaming a seat', () => {
  it('changes the name and keeps the phone', async () => {
    const misha = await join('Миша');
    await service.renameSeat(gameId, misha.seatId, ' Михаил ');
    const seat = await service.assertSeat(gameId, misha.seatId, misha.token);
    expect(seat.name).toBe('Михаил');
    await service.renameSeat(gameId, misha.seatId, 'михаил');
  });

  it("refuses another seat's name, a removed one's too", async () => {
    const { misha, lena } = await openGame();
    const rename = () => service.renameSeat(gameId, misha.seatId, 'лена');
    await expect(rename()).rejects.toThrow('That name is taken');
    await act({ type: 'removeSeat', seatId: lena.seatId });
    await expect(rename()).rejects.toThrow('That name is taken');
  });

  it('does not reach a seat of another game', async () => {
    const misha = await join('Миша');
    const other = await service.createTestGame(HOST, 'en');
    await expect(
      service.renameSeat(other.gameId, misha.seatId, 'Чужой')
    ).rejects.toThrow('Seat not found');
    await expect(
      service.setSeatMove(other.gameId, misha.seatId, true)
    ).rejects.toThrow('Seat not found');
  });
});

describe('a game from a pack', () => {
  const store = async (title: string, ownerId = HOST) => {
    const content = { ...makePack(2), title };
    const pack = await repo.createPack({ ownerId, title, content, limit: 50 });
    if (!pack) throw new Error('no pack');
    return pack;
  };
  const edited = (title: string) => ({ ...makePack(3), title });

  it('takes the pack as it is at the start, and no later edits', async () => {
    const pack = await store('Draft');
    ({ gameId } = await service.createGame(HOST, pack.id, 'ru'));
    expect((await game()).state.tvLanguage).toBe('ru');
    const misha = await join('Миша');
    await repo.updatePack({ ...pack, content: edited('Final') });

    await act({ type: 'start', chooser: misha.seatId });
    expect((await game()).content).toEqual(edited('Final'));

    await repo.updatePack({ ...pack, content: edited('Too late') });
    await act({ type: 'endRound' });
    await act({ type: 'nextRound' });
    expect((await game()).content.title).toBe('Final');
  });

  it('does not start while the pack has a mistake', async () => {
    const pack = await store('Draft');
    ({ gameId } = await service.createGame(HOST, pack.id, 'en'));
    const misha = await join('Миша');
    const broken = makePack();
    broken.rounds[0].themes[0].cells[0].answer = '';
    await repo.updatePack({ ...pack, content: broken });

    const refusal = { code: 'packIncomplete' };
    await expect(
      act({ type: 'start', chooser: misha.seatId })
    ).rejects.toMatchObject(refusal);
    await expect(service.createGame(HOST, pack.id, 'en')).rejects.toMatchObject(
      refusal
    );
  });

  it('keeps its own questions when the pack is deleted', async () => {
    const pack = await store('Draft');
    ({ gameId } = await service.createGame(HOST, pack.id, 'en'));
    const misha = await join('Миша');
    await repo.deletePack(pack.id, HOST);
    await act({ type: 'start', chooser: misha.seatId });
    expect((await game()).content.title).toBe('Draft');
  });

  it('plays two rounds to the end', async () => {
    const pack = await store('Party');
    ({ gameId } = await service.createGame(HOST, pack.id, 'en'));
    const misha = await join('Миша');
    await act({ type: 'start', chooser: misha.seatId });
    for (const round of [0, 1]) {
      expect((await game()).state).toMatchObject({ phase: 'board', round });
      for (const theme of [0, 1]) {
        for (const cell of [0, 1]) {
          await act({ type: 'openCell', theme, cell });
          await act({ type: 'nobodyKnows' });
          await act({ type: 'backToBoard' });
        }
      }
      expect((await game()).state.phase).toBe('roundEnd');
      await act({ type: round === 0 ? 'nextRound' : 'finish' });
    }
    expect((await game()).state.phase).toBe('finished');
  });

  it("is not found for another host's pack, or a missing one", async () => {
    const pack = await store('Theirs', OTHER_HOST);
    for (const [userId, packId] of [
      [HOST, pack.id],
      [HOST, 'nope'],
      [OTHER_HOST, pack.id],
    ]) {
      await expect(
        service.createGame(userId, packId, 'en')
      ).rejects.toMatchObject({ code: 'notFound' });
    }
  });
});

describe('who may do what', () => {
  it('assertSeat returns the seat for its own token only', async () => {
    const misha = await join('Миша');
    const lena = await join('Лена');

    const seat = await service.assertSeat(gameId, misha.seatId, misha.token);
    expect(seat.name).toBe('Миша');
    await expect(
      service.assertSeat(gameId, misha.seatId, lena.token)
    ).rejects.toThrow('Seat not found');
    await expect(
      service.assertSeat(gameId, 'nope', misha.token)
    ).rejects.toThrow('Seat not found');
  });

  it('assertOwner refuses another user and an owner who may not host', async () => {
    const closed = new SvoyakService(repo, {
      wait: async () => undefined,
      newId: () => 'id',
      newToken: () => 'token',
      hostIds: [],
    });

    expect((await service.assertOwner(gameId, HOST)).id).toBe(gameId);
    await expect(service.assertOwner(gameId, OTHER_HOST)).rejects.toThrow(
      'Game not found'
    );
    await expect(service.assertOwner('nope', HOST)).rejects.toThrow(
      'Game not found'
    );
    await expect(closed.assertOwner(gameId, HOST)).rejects.toThrow(
      'Game not found'
    );
  });

  it('createTestGame refuses a user who may not host', async () => {
    await expect(service.createTestGame(OTHER_HOST, 'en')).rejects.toThrow(
      'Not found'
    );
  });
});

describe('games', () => {
  it('creates a playable 3 × 3 game in the lobby', async () => {
    const { content, state, joinCode } = await game();

    expect(content).toEqual(SVOYAK_TEST_PACK);
    expect(packProblems(SVOYAK_TEST_PACK)).toEqual([]);
    expect(content.rounds[0].themes.map(({ cells }) => cells.length)).toEqual([
      3, 3, 3,
    ]);
    expect(state.phase).toBe('lobby');
    expect(joinCode).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });

  it('takes the language of the TV', async () => {
    const created = await service.createTestGame(HOST, 'ru');
    const { game: record, seats } = await service.load(created.gameId);
    expect(toPublicView(record, seats).tvLanguage).toBe('ru');
  });

  it('tries another code when one is taken, but not for ever', async () => {
    repo.takenCodes = 2;
    expect((await service.createTestGame(HOST, 'en')).gameId).toBeTruthy();

    repo.takenCodes = 100;
    await expect(service.createTestGame(HOST, 'en')).rejects.toThrow(
      'No free join code'
    );
  });

  it("lists only the user's own games", async () => {
    expect((await service.listGames(HOST)).map(({ id }) => id)).toEqual([
      gameId,
    ]);
    expect(await service.listGames(OTHER_HOST)).toEqual([]);
  });

  it('says who may host', () => {
    expect(service.mayHost(HOST)).toBe(true);
    expect(service.mayHost(OTHER_HOST)).toBe(false);
  });

  it('lists nothing for an owner who may no longer host', async () => {
    const closed = new SvoyakService(repo, {
      wait: async () => undefined,
      newId: () => 'id',
      newToken: () => 'token',
      hostIds: [],
    });
    expect(await closed.listGames(HOST)).toEqual([]);
  });
});

describe('every refusal has a code', () => {
  const press = (over: Partial<Player & { gameId: string }> = {}) =>
    service.press({
      gameId,
      seatId: 'nope',
      token: 'nope',
      openingId: null,
      reactionMs: 0,
      onSaved,
      onTested,
      ...over,
    });
  const code = async () => (await game()).joinCode;

  it.each<[string, SvoyakErrorCode, () => Promise<unknown>]>([
    [
      'a test game of a user who may not host',
      'notFound',
      () => service.createTestGame(OTHER_HOST, 'en'),
    ],
    [
      'no free join code',
      'busy',
      () => {
        repo.takenCodes = 100;
        return service.createTestGame(HOST, 'en');
      },
    ],
    ['joining an unknown code', 'notFound', () => service.join('????', 'Аня')],
    [
      'joining a finished game',
      'gameOver',
      async () => {
        await openGame();
        await act({ type: 'finish' });
        return join('Поздний');
      },
    ],
    [
      'joining a full game',
      'gameFull',
      async () => {
        for (let n = 1; n <= 30; n += 1) await join(`Player ${n}`);
        return join('Player 31');
      },
    ],
    [
      'joining under a taken name',
      'nameTaken',
      async () => {
        await join('Аня');
        return service.join(await code(), 'аня');
      },
    ],
    [
      'an unknown seat',
      'notFound',
      () => service.assertSeat(gameId, 'nope', 'nope'),
    ],
    [
      'a wrong token',
      'notFound',
      async () => {
        const { seatId } = await join('Миша');
        return service.assertSeat(gameId, seatId, 'nope');
      },
    ],
    [
      'the game of another host',
      'notFound',
      () => service.assertOwner(gameId, OTHER_HOST),
    ],
    ['a missing game', 'notFound', () => service.assertOwner('nope', HOST)],
    ['loading a missing game', 'notFound', () => service.load('nope')],
    [
      'an action in a missing game',
      'notFound',
      () => service.act('nope', 0, { type: 'finish' }),
    ],
    [
      'an action out of date',
      'stale',
      () => service.act(gameId, 7, { type: 'finish' }),
    ],
    [
      'an action the rules refuse',
      'notNow',
      () => service.act(gameId, 0, { type: 'finish' }),
    ],
    ['an undo out of date', 'stale', () => service.undo(gameId, 7)],
    [
      'an undo with nothing kept',
      'nothingToUndo',
      () => service.undo(gameId, 0),
    ],
    ['a press of an unknown seat', 'notFound', () => press()],
    [
      'a press with a wrong token',
      'notFound',
      async () => press({ seatId: (await join('Миша')).seatId }),
    ],
    [
      'a press whose winner could not be saved',
      'busy',
      async () => {
        const { misha } = await openGame();
        const { result } = await pressAt(misha, 500, 430);
        const bump = async () => {
          const { version, state } = await game();
          repo.beforeSave = null;
          await repo.saveState({ gameId, from: version, state });
          repo.beforeSave = bump;
        };
        repo.beforeSave = bump;
        await passTime(450);
        return result;
      },
    ],
  ])('%s', async (_, expected, refused) => {
    const error = await refused().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(SvoyakError);
    expect(error).toMatchObject({ code: expected });
  });
});
