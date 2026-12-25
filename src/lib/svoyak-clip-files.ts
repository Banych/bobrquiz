const loadFile = async (url: string, signal: AbortSignal): Promise<Blob> => {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${response.status} for a clip`);
  return response.blob();
};

/** One that hangs must not hold up the others. */
const MAX_LOAD_MS = 120_000;

type Browser = {
  load: (url: string, signal: AbortSignal) => Promise<Blob>;
  keep: (file: Blob) => string;
  revoke: (address: string) => void;
};

const BROWSER: Browser = {
  load: loadFile,
  keep: (file) => URL.createObjectURL(file),
  revoke: (address) => URL.revokeObjectURL(address),
};

/**
 * Loads the round's clips ahead, one at a time, so that a question opens without
 * a wait. One that is not here yet, or did not load, plays from its own address.
 */
export function createClipFiles({ load, keep, revoke }: Browser = BROWSER) {
  const kept = new Map<string, string>();
  let queue: string[] = [];
  let current: { url: string; controller: AbortController } | null = null;

  const loadNext = async (): Promise<void> => {
    const url = queue.shift();
    if (url === undefined) return;
    const mine = { url, controller: new AbortController() };
    current = mine;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('It took too long'));
        mine.controller.abort();
      }, MAX_LOAD_MS);
    });
    try {
      const file = await Promise.race([
        load(url, mine.controller.signal),
        tooLong,
      ]);
      if (current === mine) kept.set(url, keep(file));
    } catch (error) {
      if (current === mine) console.warn('[svoyak] a clip did not load', error);
    } finally {
      clearTimeout(timer);
    }
    if (current !== mine) return;
    current = null;
    await loadNext();
  };

  return {
    /** Replaces the list: the files of other rounds are let go. */
    want: (urls: string[]): void => {
      for (const [url, address] of kept) {
        if (urls.includes(url)) continue;
        revoke(address);
        kept.delete(url);
      }
      if (current && !urls.includes(current.url)) {
        current.controller.abort();
        current = null;
      }
      queue = urls.filter((url) => !kept.has(url) && url !== current?.url);
      if (!current) void loadNext();
    },
    addressOf: (url: string): string => kept.get(url) ?? url,
  };
}
