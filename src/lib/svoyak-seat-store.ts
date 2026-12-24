/** Proves that this phone holds the seat; the token is a secret. */
export type StoredSeat = { seatId: string; token: string };

const keyOf = (gameId: string): string => `svoyak:seat:${gameId}`;
/** The QR code holds the join code, not the game's id. */
const codeKeyOf = (joinCode: string): string => `svoyak:code:${joinCode}`;

/** Used when the browser refuses storage: lasts until the page closes. */
const remembered = new Map<string, StoredSeat>();
const rememberedGames = new Map<string, string>();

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

/** The game this phone has a seat in, by its join code. */
export function findSeatGame(joinCode: string): string | null {
  let gameId: string | null = null;
  try {
    gameId = localStorage.getItem(codeKeyOf(joinCode));
  } catch {
    // Remembered below
  }
  gameId ??= rememberedGames.get(joinCode) ?? null;
  return gameId && loadSeat(gameId) ? gameId : null;
}

export function saveSeat(
  gameId: string,
  seat: StoredSeat,
  joinCode: string
): void {
  remembered.set(gameId, seat);
  rememberedGames.set(joinCode, gameId);
  try {
    localStorage.setItem(keyOf(gameId), JSON.stringify(seat));
    localStorage.setItem(codeKeyOf(joinCode), gameId);
  } catch {
    // Remembered above
  }
}
