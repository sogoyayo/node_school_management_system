/**
 * A student's sittings of one course's quiz.
 *
 * Attempts are auto-scored on submission, so there is no in-progress state to
 * model — an {@link Attempt} only ever exists as a completed record.
 *
 * Retakes append rather than overwrite: the history is kept, and the **last**
 * entry is the student's live standing, even when an earlier attempt scored
 * higher. Only the raw score is stored; the letter is derived later.
 */

import type { Answer } from './question.js';

export interface Attempt {
  /** 1-based, shown to the student as "attempt 2". */
  readonly number: number;
  readonly responses: readonly Answer[];
  readonly score: number;
}
