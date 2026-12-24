/** Deeper than any file people write by hand. */
const MAX_DEPTH = 100;

const SPACE = /[ \t\n\r]*/y;
const TEXT = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"/y;
const PLAIN = /true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/**
 * The line, from 1, where a text stops being JSON; null when it is JSON.
 * Browsers say it differently or not at all, so this looks itself.
 */
export function jsonErrorLine(text: string): number | null {
  let at = 0;
  const take = (pattern: RegExp): boolean => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found) at = pattern.lastIndex;
    return found !== null;
  };
  const takeSign = (sign: string): boolean => {
    take(SPACE);
    if (text[at] !== sign) return false;
    at += 1;
    return true;
  };
  const items = (close: string, item: () => boolean): boolean => {
    if (takeSign(close)) return true;
    do {
      if (!item()) return false;
    } while (takeSign(','));
    return takeSign(close);
  };
  const value = (depth: number): boolean => {
    if (depth > MAX_DEPTH) return false;
    if (takeSign('{')) {
      return items('}', () => {
        take(SPACE);
        return take(TEXT) && takeSign(':') && value(depth + 1);
      });
    }
    if (takeSign('[')) return items(']', () => value(depth + 1));
    return take(TEXT) || take(PLAIN);
  };

  const isRead = value(0);
  take(SPACE);
  if (isRead && at === text.length) return null;
  return text.slice(0, at).split('\n').length;
}
