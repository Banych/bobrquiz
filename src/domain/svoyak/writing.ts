/** What a seat has typed for one `askId`; empty when it deleted its text. */
export type Entry = { seatId: string; answer: string };

/** An answer after the host has confirmed the right ones. */
export type WrittenAnswer = Entry & { correct: boolean };

const comparable = (text: string): string =>
  text.normalize('NFC').trim().toLowerCase();

/** Whether the remote ticks a typed answer by itself. */
export const isSameAnswer = (typed: string, right: string): boolean =>
  comparable(typed) !== '' && comparable(typed) === comparable(right);
