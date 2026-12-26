import { z } from 'zod';
import { MAX_PRICE, SPECIAL_TYPES } from '@domain/svoyak/pack';
import { MAX_SEATS_EVER, type HostAction } from '@domain/svoyak/state';
import { PLAYER_ANSWER_MAX_LENGTH } from './player-input-limits';
import { PlayerNameSchema } from './player.dto';

// Screens, routes and texts import DTOs only, so they find these here
export {
  SVOYAK_ERROR_CODES,
  SvoyakError,
  type SvoyakErrorCode,
} from '@domain/svoyak/error';
export {
  MAX_PRICE,
  MELT_STEP_MS,
  meltedPrice,
  type SpecialType,
} from '@domain/svoyak/pack';
export {
  MAX_SEATS,
  type HostAction,
  type Language,
} from '@domain/svoyak/state';

export const LanguageSchema = z.enum(['en', 'ru']);

const ScoreChangeSchema = z.object({
  seatId: z.string(),
  from: z.number(),
  to: z.number(),
});

/** A player in the game. Its id is visible to everybody and grants nothing. */
export const PublicSeatSchema = z.object({
  id: z.string(),
  name: z.string(),
  score: z.number(),
  /** Pressed its button in the lobby. */
  tested: z.boolean(),
  /**
   * Which one to join it was, from 0, removed seats counted. It chooses the
   * seat's colour, so it must not move when somebody else is removed.
   */
  color: z.number(),
});

/**
 * What everybody may know: broadcast, and shown on the phones. It never holds
 * a question, an answer or the type of a cell that is not open yet.
 */
export const PublicViewSchema = z.object({
  gameId: z.string(),
  /** Rises with every change; a view with a lower one is older. */
  version: z.number(),
  joinCode: z.string(),
  /** Phones and the remote choose their own. */
  tvLanguage: LanguageSchema,
  phase: z.enum(['lobby', 'board', 'question', 'roundEnd', 'finished']),
  roundName: z.string().nullable(),
  /** Counts from 1. */
  roundNumber: z.number(),
  roundCount: z.number(),
  /** Wrong answers cost nothing in this round; false before the start. */
  noMinus: z.boolean(),
  /** How many normal cells of it are special ones; 0 before the start. */
  surprises: z.number(),
  /** The current round's; empty before the start. */
  board: z.array(
    z.object({
      theme: z.string(),
      cells: z.array(z.object({ price: z.number(), used: z.boolean() })),
    })
  ),
  /** In join order, without removed ones. */
  seats: z.array(PublicSeatSchema),
  chooser: z.string().nullable(),
  question: z
    .object({
      /** Null in the warm-up. */
      theme: z.string().nullable(),
      price: z.number(),
      /** Stays set while the winner of this opening is judged. */
      openingId: z.string().nullable(),
      /** Seats whose button works now. */
      mayPress: z.array(z.string()),
      winner: z
        .object({ seatId: z.string(), reactionMs: z.number() })
        .nullable(),
      revealed: z.boolean(),
      /** Its texts are the dictionary's, and it gives no points. */
      warmUp: z.boolean(),
      /** The last winner, while the host makes them start later. */
      slowed: z.string().nullable(),
      /** The kind of the open cell; null when it is a normal one. */
      special: z.enum(SPECIAL_TYPES).nullable(),
      /** The TV shows that kind, and the question comes later. */
      intro: z.boolean(),
      /** Who alone answers, without a buzzer: a question from the bag. */
      answerer: z.string().nullable(),
      /**
       * The price falls while the buzzer is open: the whole price, how long it
       * had leaked before this opening, and how long this one is open.
       */
      leak: z
        .object({ full: z.number(), ms: z.number(), openMs: z.number() })
        .nullable(),
      /** Who lost the price to the right answer. */
      robbed: z.string().nullable(),
      /** What a gift brought, once the host has decided; may be 0. */
      gift: z.object({ seatId: z.string(), points: z.number() }).nullable(),
      /** Scores that the right answer changed instead of bringing the price. */
      changed: z.array(ScoreChangeSchema),
      changedBy: z.string().nullable(),
      /**
       * Everybody types an answer for `askId` while it is open. Null before
       * that, and in every other kind of cell.
       */
      writing: z.object({ askId: z.string(), open: z.boolean() }).nullable(),
      /** Who typed the right answer; empty until the host has confirmed it. */
      right: z.array(z.string()),
    })
    .nullable(),
});

/** The clip of the open question, or of its answer once revealed. */
export const OpenClipSchema = z.object({
  /** A new one means: play from the start. */
  startId: z.string(),
  /** By the host's keys. While a winner is judged the TV holds it anyway. */
  playing: z.boolean(),
  /** Seconds. */
  from: z.number().optional(),
  to: z.number().optional(),
  /** Null when it was deleted from the pack. */
  file: z
    .object({ kind: z.enum(['image', 'video', 'sound']), url: z.string() })
    .nullable(),
});

/** Shown with the right answer; `from` and `to` are seconds of a video. */
export const OpenLinkSchema = z.object({
  url: z.string(),
  from: z.number().optional(),
  to: z.number().optional(),
});

/** For the owner's TV: the open question, and its answer once revealed. */
export const TvViewSchema = z.object({
  public: PublicViewSchema,
  /** Null while the TV shows the surprise of a special cell. */
  questionText: z.string().nullable(),
  answer: z.string().nullable(),
  clip: OpenClipSchema.nullable(),
  /** Null before the answer is revealed, and when the answer has a clip. */
  answerLink: OpenLinkSchema.nullable(),
  /** How many have typed something, until the host confirms the answers. */
  wroteCount: z.number(),
  /** What everybody typed; empty until the host has confirmed it. */
  written: z.array(
    z.object({ seatId: z.string(), answer: z.string(), correct: z.boolean() })
  ),
  /**
   * Addresses of the round's clips, those of answers too, so that a cell opens
   * without a wait. In an order that says nothing about the cells.
   */
  loadAhead: z.array(z.string()),
});

/** For the host only: the answer is there from the start. */
export const RemoteViewSchema = z.object({
  public: PublicViewSchema,
  questionText: z.string().nullable(),
  answer: z.string().nullable(),
  note: z.string().nullable(),
  /** Of the current opening: the best reaction first, late ones last. */
  presses: z.array(
    z.object({
      seatId: z.string(),
      reactionMs: z.number(),
      late: z.boolean(),
    })
  ),
  canUndo: z.boolean(),
  /** Seats that wait for a new phone. */
  moving: z.array(z.string()),
  /** The switch that makes the last winner start later. */
  slowLastWinner: z.boolean(),
  clip: OpenClipSchema.nullable(),
  /** The TV will show a link with the answer: the host goes on by hand. */
  hasAnswerLink: z.boolean(),
  /** What the open gift would bring; null when none is open. */
  giftPoints: z.number().nullable(),
  /** Who may get the open question from the bag; empty when none is given now. */
  receivers: z.array(z.string()),
  /** Whose score the winner may change instead of taking the price. */
  targets: z.array(z.string()),
  /** How many have typed something, until the host confirms the answers. */
  wroteCount: z.number(),
  /**
   * What each player typed, also nothing, between closing and confirming.
   * `matches`: it is the right answer, but for case and outer spaces.
   */
  answers: z.array(
    z.object({ seatId: z.string(), answer: z.string(), matches: z.boolean() })
  ),
});

/**
 * Postgres cannot store a NUL, and no other control character belongs in a
 * line of text. Joined emoji pass: their joiner is not a control character.
 */
const isPlainLine = (text: string): boolean => !/\p{Cc}/u.test(text);
const PLAIN_LINE = 'Control characters are not allowed';

/** Turned text could make one player look like another. */
const hasNoTurnedText = (text: string): boolean =>
  !/[\u{202a}-\u{202e}\u{2066}-\u{2069}]/u.test(text);
/** Invisible characters alone would be a player without a name. */
const isVisible = (text: string): boolean => /[^\p{Cf}\s]/u.test(text);

/** Ids are made by the server; the cap keeps a long one out of the queries. */
export const IdSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isPlainLine, PLAIN_LINE);
/** The version of the game that the host was looking at. */
const VersionSchema = z.int().min(0);
const IndexSchema = z.int().min(0);
const MAX_SCORE = 1_000_000;

/** What the remote and the TV may send; the server alone names a winner. */
export const HostActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('warmUp') }),
  z.object({ type: z.literal('start'), chooser: IdSchema }),
  z.object({
    type: z.literal('openCell'),
    theme: IndexSchema,
    cell: IndexSchema,
  }),
  z.object({ type: z.literal('showQuestion') }),
  z.object({
    type: z.literal('giveQuestion'),
    seatId: IdSchema,
    price: z.int().min(1).max(MAX_PRICE),
  }),
  z.object({ type: z.literal('openBuzzer') }),
  z.object({ type: z.literal('judge'), correct: z.boolean() }),
  z.object({ type: z.literal('changeScores'), seatId: IdSchema }),
  z.object({ type: z.literal('giveGift'), give: z.boolean() }),
  z.object({ type: z.literal('openWriting') }),
  z.object({ type: z.literal('closeWriting') }),
  z.object({
    type: z.literal('confirmWriting'),
    // An undo can bring removed seats back beside those that took their place
    correct: z.array(IdSchema).max(MAX_SEATS_EVER),
  }),
  z.object({ type: z.literal('nobodyKnows') }),
  z.object({ type: z.literal('backToBoard') }),
  z.object({ type: z.literal('playClip') }),
  z.object({ type: z.literal('pauseClip') }),
  z.object({ type: z.literal('restartClip') }),
  z.object({ type: z.literal('clipStarted'), startId: IdSchema }),
  z.object({ type: z.literal('setChooser'), seatId: IdSchema }),
  z.object({
    type: z.literal('setScore'),
    seatId: IdSchema,
    score: z.int().min(-MAX_SCORE).max(MAX_SCORE),
  }),
  z.object({ type: z.literal('removeSeat'), seatId: IdSchema }),
  z.object({ type: z.literal('setTvLanguage'), language: LanguageSchema }),
  z.object({ type: z.literal('setSlowLastWinner'), on: z.boolean() }),
  z.object({ type: z.literal('endRound') }),
  z.object({ type: z.literal('nextRound') }),
  z.object({ type: z.literal('finish') }),
]) satisfies z.ZodType<HostAction>;

export const CreateTestGameRequestSchema = z.object({
  test: z.literal(true),
  tvLanguage: LanguageSchema,
});

const SeatNameSchema = PlayerNameSchema.refine(isPlainLine, PLAIN_LINE)
  .refine(hasNoTurnedText, 'Text direction marks are not allowed')
  .refine(isVisible, 'A name must be visible');

export const JoinRequestSchema = z.object({
  joinCode: z
    .string()
    .trim()
    .toUpperCase()
    .min(1)
    .max(20)
    .refine(isPlainLine, PLAIN_LINE),
  name: SeatNameSchema,
});

/** What the host changes about a seat, one thing at a time. */
export const ChangeSeatRequestSchema = z.union([
  z.strictObject({ name: SeatNameSchema }),
  z.strictObject({ moveOpen: z.boolean() }),
]);

export const PressRequestSchema = z.object({
  seatId: IdSchema,
  /** Null when no buzzer is open: the button test in the lobby. */
  openingId: IdSchema.nullable(),
  reactionMs: z.int().min(0).max(600_000),
});

/**
 * What a phone saves while its player types. Characters that have no place in a
 * line become spaces: a refusal would lose the answer.
 */
export const WriteAnswerRequestSchema = z.object({
  askId: IdSchema,
  answer: z
    .string()
    .max(PLAYER_ANSWER_MAX_LENGTH)
    .transform((text) =>
      text.replace(/[\p{Cc}\u{202a}-\u{202e}\u{2066}-\u{2069}]/gu, ' ').trim()
    ),
});

export const ActRequestSchema = z.object({
  from: VersionSchema,
  action: HostActionSchema,
});

export const UndoRequestSchema = z.object({ from: VersionSchema });

export type PressResult = {
  result: 'won' | 'lost' | 'late' | 'closed' | 'tested';
  /** With `lost`: who was first, and by how much. */
  winnerName?: string;
  behindMs?: number;
};

/** `closed`: the host has ended the writing, or asks something else by now. */
export type WriteAnswerResult = { result: 'saved' | 'closed' };

/** What a seat has typed so far; `askId` is null when nothing is asked. */
export type OwnAnswer = { askId: string | null; answer: string };

export type SeatChange = z.infer<typeof ChangeSeatRequestSchema>;
export type ScoreChange = z.infer<typeof ScoreChangeSchema>;
export type PublicSeat = z.infer<typeof PublicSeatSchema>;
export type PublicView = z.infer<typeof PublicViewSchema>;
export type OpenClip = z.infer<typeof OpenClipSchema>;
export type AnswerLink = z.infer<typeof OpenLinkSchema>;
export type TvView = z.infer<typeof TvViewSchema>;
export type RemoteView = z.infer<typeof RemoteViewSchema>;
