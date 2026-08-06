/**
 * Grading scales.
 *
 * Each course owns a scale that its teacher may edit, which makes
 * {@link buildTemplate} the most safety-critical function in the program: a
 * scale with a gap or an overlap in it silently mis-grades every student in
 * the course, and nothing downstream would notice.
 *
 * So the builder is the only sanctioned way to make one, and it refuses
 * anything that does not cover `0..100` exactly once.
 *
 * Grades are never stored — only raw scores are. A letter is derived through
 * whatever scale the course holds *now*, so editing a scale re-grades the
 * whole course instantly and a stale grade is not representable.
 */

/** One row of a scale, inclusive at both ends. */
export interface Band {
  readonly letter: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
}

export interface GradingTemplate {
  /** Sorted descending by `min`, contiguous, covering 0..100. */
  readonly bands: readonly Band[];
  readonly passMark: number;
}

export const band = (letter: string, label: string, min: number, max: number): Band => ({
  letter: letter.toUpperCase(),
  label,
  min,
  max,
});

export const contains = (b: Band, score: number): boolean =>
  score >= b.min && score <= b.max;

/**
 * Returned by {@link gradeFor} only if the internal invariant were ever
 * violated. Keeping it as a value rather than a throw means a bug here
 * degrades to a visible `?` rather than killing the session.
 */
export const UNCLASSIFIED: Band = band('?', 'unclassified', 0, 100);
