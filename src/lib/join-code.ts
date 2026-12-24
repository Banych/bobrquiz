/**
 * Four random uppercase alphanumeric characters, without the ambiguous
 * I, 1, O and 0.
 */
export function generateShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    { length: 4 },
    () => chars[Math.floor(Math.random() * chars.length)]
  ).join('');
}

/**
 * Generate a unique join code for quiz sessions.
 * Format: JOIN-XXXX (4 uppercase alphanumeric chars)
 */
export function generateJoinCode(): string {
  return `JOIN-${generateShortCode()}`;
}
