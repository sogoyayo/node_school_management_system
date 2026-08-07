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

export class AttemptLog {
  #attempts: Attempt[] = [];

  /** Records a sitting. The new attempt immediately becomes the live one. */
  push(responses: readonly Answer[], score: number): Attempt {
    const attempt: Attempt = { number: this.#attempts.length + 1, responses, score };
    this.#attempts.push(attempt);
    return attempt;
  }

  /** The attempt that counts. */
  get latest(): Attempt | null {
    return this.#attempts.at(-1) ?? null;
  }

  /** The one before the live attempt, for "previous attempt: 60" lines. */
  get previous(): Attempt | null {
    return this.#attempts.length >= 2 ? (this.#attempts.at(-2) as Attempt) : null;
  }

  get all(): readonly Attempt[] {
    return [...this.#attempts];
  }

  get count(): number {
    return this.#attempts.length;
  }

  get isEmpty(): boolean {
    return this.#attempts.length === 0;
  }

  /** The score that counts, or `null` if the quiz has not been sat. */
  get liveScore(): number | null {
    return this.latest?.score ?? null;
  }

  /**
   * Best score ever achieved — shown alongside the live one so a student whose
   * retake went down can see what happened.
   */
  get bestScore(): number | null {
    if (this.#attempts.length === 0) return null;
    return Math.max(...this.#attempts.map((a) => a.score));
  }
}
