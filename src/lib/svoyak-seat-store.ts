/** Proves that this phone holds the seat; the token is a secret. */
export type StoredSeat = { seatId: string; token: string };

const keyOf = (gameId: string): string => `svoyak:seat:${gameId}`;

/** Used when the browser refuses storage: lasts until the page closes. */
const remembered = new Map<string, StoredSeat>();

const isSeat = (value: unknown): value is StoredSeat => {
  if (typeof value !== 'object' || value === null) return false;
  const { seatId, token } = value as Partial<Record<string, unknown>>;
  return (
    typeof seatId === 'string' &&
    seatId !== '' &&
    typeof token === 'string' &&
    // It goes into a request header, which refuses other characters
    /^[\w-]+$/.test(token)
  );
};

const readStored = (gameId: string): StoredSeat | null => {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(keyOf(gameId)) ?? 'null'
    );
    return isSeat(stored) ? stored : null;
  } catch {
    return null;
  }
};

export function loadSeat(gameId: string): StoredSeat | null {
  return readStored(gameId) ?? remembered.get(gameId) ?? null;
}

export function saveSeat(gameId: string, seat: StoredSeat): void {
  remembered.set(gameId, seat);
  try {
    localStorage.setItem(keyOf(gameId), JSON.stringify(seat));
  } catch {
    // Remembered above
  }
}
