/**
 * Is this chat message feedback about the APP? Those are copied to the admin's
 * feedback list. A word like "problem" or "improve" alone is not enough: "solve
 * this problem" is a study question, and used to be filed as a 0-star review.
 */
export function isAppFeedback(message: string): boolean {
  const aboutApp = /\b(app|application|website|site|platform|study\s?bud(dy|die)(\s?ai)?|chat\s?bot|timer|leaderboard|dashboard|log\s?in|button)\b/i;
  const opinion = /\b(feedback|suggest(ion|ions)?|improve(ment|ments)?|bugs?|issues?|problems?|complain(t|ts)?|not working|doesn'?t work|broken|crash(es|ed|ing)?|stuck)\b/i;
  return aboutApp.test(message) && opinion.test(message);
}
