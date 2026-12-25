import { cleanCode, cleanLine } from './svoyak-api';

/** As `generateShortCode` makes them; the quiz's codes start with "JOIN-". */
const CODE = /^[A-Z0-9]{4}$/;

/** Where a code typed on the quiz's join page leads; null for a quiz code. */
export function svoyakJoinPath(code: string, name: string): string | null {
  const joinCode = cleanCode(code);
  if (!CODE.test(joinCode)) return null;
  const query = new URLSearchParams({ code: joinCode, name: cleanLine(name) });
  return `/svoyak?${query}`;
}

/** The way back for a code this mode does not know: half a quiz code is completed. */
export function quizJoinPath(code: string): string {
  const joinCode = cleanCode(code);
  const quizCode = CODE.test(joinCode) ? `JOIN-${joinCode}` : joinCode;
  return `/join?${new URLSearchParams({ code: quizCode })}`;
}
