import { z } from 'zod';

/** A player in the game. Its id is visible to everybody and grants nothing. */
export const PublicSeatSchema = z.object({
  id: z.string(),
  name: z.string(),
  score: z.number(),
  /** Pressed its button in the lobby. */
  tested: z.boolean(),
});

/**
 * What everybody may know: broadcast, and shown on the phones. It never holds
 * a question, an answer or the type of a cell.
 */
export const PublicViewSchema = z.object({
  gameId: z.string(),
  /** Rises with every change; a view with a lower one is older. */
  version: z.number(),
  joinCode: z.string(),
  phase: z.enum(['lobby', 'board', 'question', 'roundEnd', 'finished']),
  roundName: z.string().nullable(),
  /** Counts from 1. */
  roundNumber: z.number(),
  roundCount: z.number(),
  /** The current round's; empty in the lobby. */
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
      theme: z.string(),
      price: z.number(),
      /** Stays set while the winner of this opening is judged. */
      openingId: z.string().nullable(),
      /** Seats whose button works now. */
      mayPress: z.array(z.string()),
      winner: z
        .object({ seatId: z.string(), reactionMs: z.number() })
        .nullable(),
      revealed: z.boolean(),
    })
    .nullable(),
});

/** For the owner's TV: the open question, and its answer once revealed. */
export const TvViewSchema = z.object({
  public: PublicViewSchema,
  questionText: z.string().nullable(),
  answer: z.string().nullable(),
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
});

export type PublicSeat = z.infer<typeof PublicSeatSchema>;
export type PublicView = z.infer<typeof PublicViewSchema>;
export type TvView = z.infer<typeof TvViewSchema>;
export type RemoteView = z.infer<typeof RemoteViewSchema>;
