/**
 * The most recent turns that fit. The AI proxy refuses a request with more than
 * 24 messages or 60,000 characters, so sending a whole long chat broke it from
 * that point on. The newest message is always kept.
 */
export function recentTurns<T extends { content: string }>(
  messages: T[],
  maxTurns = 10,
  maxChars = 30_000
): T[] {
  const kept: T[] = [];
  let chars = 0;
  for (let i = messages.length - 1; i >= 0 && kept.length < maxTurns; i--) {
    chars += messages[i].content.length;
    if (kept.length > 0 && chars > maxChars) break;
    kept.unshift(messages[i]);
  }
  return kept;
}
