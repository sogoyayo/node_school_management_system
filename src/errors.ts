/**
 * Every way this program can refuse to do something.
 *
 * Rust returns `Result<T, AppError>`; the JavaScript equivalent is to throw,
 * so every service throws one of these and callers use `try`/`catch` where
 * Rust used `?`.
 *
 * Each subclass carries the data needed to explain itself. A refusal that
 * reads "score 40 is below the pass mark of 50" is worth ten that read "not
 * allowed".
 */

/** Why a grading scale was rejected. */
export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class TooFewBands extends TemplateError {
  constructor(readonly count: number) {
    super(`a grading template needs at least 2 bands, got ${count}`);
  }
}

export class InvertedBand extends TemplateError {
  constructor(readonly letter: string, readonly min: number, readonly max: number) {
    super(`band ${letter} has min ${min} above max ${max}`);
  }
}

export class DuplicateLetter extends TemplateError {
  constructor(readonly letter: string) {
    super(`grade letter ${letter} is used more than once`);
  }
}

export class Gap extends TemplateError {
  constructor(readonly after: number, readonly before: number) {
    super(`gap in the scale: nothing covers ${after + 1}..${before - 1}`);
  }
}
