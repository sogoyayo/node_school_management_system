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

import {
  DuplicateLetter,
  Gap,
  InvertedBand,
  MissingCeiling,
  MissingFloor,
  Overlap,
  PassMarkOffBoundary,
  PassMarkOutOfRange,
  TooFewBands,
} from '../errors.js';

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

/** Validates a candidate scale and takes ownership of it. */
export function buildTemplate(
  candidate: readonly Band[],
  passMark: number,
): GradingTemplate {
  if (candidate.length < 2) {
    throw new TooFewBands(candidate.length);
  }

  for (const b of candidate) {
    if (b.min > b.max) throw new InvertedBand(b.letter, b.min, b.max);
  }

  const seen = new Set<string>();
  for (const b of candidate) {
    if (seen.has(b.letter)) throw new DuplicateLetter(b.letter);
    seen.add(b.letter);
  }

  // Highest band first, so the scale reads the way it is printed.
  const ordered = [...candidate].sort((a, b) => b.min - a.min);

  const highest = Math.max(...ordered.map((b) => b.max));
  if (highest !== 100) throw new MissingCeiling(highest);
  const lowest = Math.min(...ordered.map((b) => b.min));
  if (lowest !== 0) throw new MissingFloor(lowest);

  // Walk neighbouring pairs: the lower band must stop exactly one point below
  // where the upper one starts.
  for (let i = 0; i + 1 < ordered.length; i++) {
    const upper = ordered[i] as Band;
    const lower = ordered[i + 1] as Band;
    if (lower.max >= upper.min) {
      throw new Overlap(upper.letter, lower.letter, upper.min);
    }
    if (lower.max + 1 !== upper.min) {
      throw new Gap(lower.max, upper.min);
    }
  }

  if (!Number.isInteger(passMark) || passMark < 0 || passMark > 100) {
    throw new PassMarkOutOfRange(passMark);
  }

  // A pass mark inside a band would split it: two students sharing a letter,
  // one passing and one not.
  if (!ordered.some((b) => b.min === passMark)) {
    const containing = ordered.find((b) => contains(b, passMark))?.letter ?? '?';
    throw new PassMarkOffBoundary(passMark, containing);
  }

  return { bands: ordered, passMark };
}

/**
 * The scale every course starts with.
 *
 * Ten questions worth ten points each means scores are always multiples of
 * ten, so the bands are cut on multiples of ten too — otherwise a band like
 * `45..49` could never be awarded to anyone.
 */
export const defaultScale = (): GradingTemplate =>
  buildTemplate(
    [
      band('A', 'Distinction', 90, 100),
      band('B', 'Very good', 80, 89),
      band('C', 'Good', 70, 79),
      band('D', 'Credit', 60, 69),
      band('E', 'Pass', 50, 59),
      band('F', 'Fail', 0, 49),
    ],
    50,
  );

/** Total by construction: the bands cover 0..100 and the score is clamped. */
export function gradeFor(template: GradingTemplate, score: number): Band {
  const clamped = Math.max(0, Math.min(100, score));
  return template.bands.find((b) => contains(b, clamped)) ?? UNCLASSIFIED;
}

export const passed = (template: GradingTemplate, score: number): boolean =>
  score >= template.passMark;

/**
 * Bands no student could ever be awarded, given that scores only land on
 * multiples of `step`.
 *
 * Advisory, not an error — an unusual scale may be deliberate.
 */
export function unreachableBands(template: GradingTemplate, step: number): string[] {
  if (step <= 0) return [];
  return template.bands
    .filter((b) => {
      for (let score = b.min; score <= b.max; score++) {
        if (score % step === 0) return false;
      }
      return true;
    })
    .map((b) => b.letter);
}

/** The highest grade on this scale, for the closing quiz message. */
export const topLetter = (template: GradingTemplate): string | null =>
  template.bands[0]?.letter ?? null;
