import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const seat = { seatId: 's1', token: 'tok_en-1' };

/** A fresh module: it remembers seats when the browser cannot. */
const load = async () => {
  vi.resetModules();
  return import('@lib/svoyak-seat-store');
};

const stubStorage = (over: Partial<Storage> = {}) => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    ...over,
  });
  return items;
};

const refuse = () => {
  throw new Error('SecurityError');
};

beforeEach(() => void stubStorage());
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the seat store', () => {
  it('saves a seat for a later visit, per game', async () => {
    const items = stubStorage();
    (await load()).saveSeat('g1', seat);
    expect([...items.keys()]).toEqual(['svoyak:seat:g1']);
    const later = await load();
    expect(later.loadSeat('g1')).toEqual(seat);
    expect(later.loadSeat('g2')).toBeNull();
  });

  it('returns null when storage throws', async () => {
    stubStorage({ getItem: refuse, setItem: refuse });
    expect((await load()).loadSeat('g1')).toBeNull();
  });

  it('returns null when there is no storage at all', async () => {
    vi.stubGlobal('localStorage', undefined);
    expect((await load()).loadSeat('g1')).toBeNull();
  });

  it('keeps a seat until the page closes when storage throws', async () => {
    stubStorage({ getItem: refuse, setItem: refuse });
    const store = await load();
    expect(() => store.saveSeat('g1', seat)).not.toThrow();
    expect(store.loadSeat('g1')).toEqual(seat);
  });

  it.each([
    'not json',
    'null',
    '[]',
    '{"seatId":"s1"}',
    '{"seatId":1,"token":"t"}',
    '{"seatId":"s1","token":""}',
    '{"seatId":"s1","token":"not a header: я"}',
  ])('returns null for junk: %s', async (junk) => {
    stubStorage().set('svoyak:seat:g1', junk);
    expect((await load()).loadSeat('g1')).toBeNull();
  });
});
