/** Suffix shown next to questions removed from the form but kept for their answers. */
export const ARCHIVED_QUESTION_SUFFIX = " (removida)"

/**
 * Title to show in results views (table, analytics, CSV, public report).
 * Archived questions keep their answers, so they're still listed, but flagged.
 */
export function resultsQuestionTitle(question: { title: string; archivedAt: Date | null }): string {
  return question.archivedAt ? `${question.title}${ARCHIVED_QUESTION_SUFFIX}` : question.title
}
