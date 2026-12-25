import { describe, expect, it } from 'vitest';
import { generateJoinCode, generateShortCode } from '@lib/join-code';
import { quizJoinPath, svoyakJoinPath } from '@lib/svoyak-code';

describe('svoyakJoinPath', () => {
  it.each([
    ['abcd', 'Аня', '/svoyak?code=ABCD&name=%D0%90%D0%BD%D1%8F'],
    [' ab 2d ', ' Ann & Lee ', '/svoyak?code=AB2D&name=Ann+%26+Lee'],
  ])('%j with the name %j leads to this mode', (code, name, path) =>
    expect(svoyakJoinPath(code, name)).toBe(path)
  );

  it.each(['JOIN-ABCD', 'join-abcd', 'TRYBOBR', 'ABC', 'ABCDE', 'AB-D', ''])(
    'leaves %j to the quiz',
    (code) => expect(svoyakJoinPath(code, 'Аня')).toBeNull()
  );

  it('tells apart the codes that both modes make', () => {
    expect(svoyakJoinPath(generateShortCode(), 'Аня')).not.toBeNull();
    expect(svoyakJoinPath(generateJoinCode(), 'Аня')).toBeNull();
  });
});

describe('quizJoinPath', () => {
  it.each([
    ['kytx', '/join?code=JOIN-KYTX'],
    [' join-kytx ', '/join?code=JOIN-KYTX'],
    ['A&B', '/join?code=A%26B'],
  ])('%j goes back to the quiz', (code, path) =>
    expect(quizJoinPath(code)).toBe(path)
  );
});
