import { describe, expect, it } from 'vitest';
import { jsonErrorLine } from '@lib/json-error';

describe('jsonErrorLine', () => {
  it.each([
    '{}',
    ' [] ',
    String.raw`"a \" \\ \n b"`,
    '-1.5e+3',
    '{"a":[1,true,null,{"b":"c"}],\n"d":false}\n',
  ])('finds nothing in %j', (json) => {
    expect(() => JSON.parse(json)).not.toThrow();
    expect(jsonErrorLine(json)).toBeNull();
  });

  it.each([
    ['', 1],
    ['{"a": 1,}', 1],
    ['{\n"a": 1,\n}', 3],
    ['[\n1,\n2,\n]', 4],
    ['{\n"a": 1\n"b": 2\n}', 3],
    ['{\n"a": "open\n}', 2],
    ["{'a': 1}", 1],
    ['{a: 1}', 1],
    ['{"a": 01}', 1],
    ['{} {}', 1],
    [String.raw`{"a": "\q"}`, 1],
    ['{\n"a": [1', 2],
  ])('%j fails at line %d', (json, line) => {
    expect(() => JSON.parse(json)).toThrow();
    expect(jsonErrorLine(json)).toBe(line);
  });

  it('survives a file made only of brackets', () => {
    expect(jsonErrorLine('['.repeat(500_000))).toBe(1);
  });
});
