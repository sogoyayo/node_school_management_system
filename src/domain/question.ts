/**
 * Questions and answers.
 *
 * A question is exactly one of three shapes, each carrying different data.
 * Rust expresses that as an enum with payloads; the TypeScript equivalent is a
 * discriminated union, which `switch` narrows exhaustively — the `never` check
 * in the default arm turns a missing case into a compile error.
 */

export type QuestionKind =
  | { readonly type: 'multipleChoice'; readonly options: readonly string[]; readonly correct: number }
  | { readonly type: 'trueFalse'; readonly correct: boolean }
  | { readonly type: 'fillInGap'; readonly accepted: readonly string[] };

export type Answer =
  | { readonly type: 'choice'; readonly index: number }
  | { readonly type: 'bool'; readonly value: boolean }
  | { readonly type: 'text'; readonly value: string };

export interface Question {
  readonly prompt: string;
  readonly kind: QuestionKind;
}

/** Proves a switch covered every variant. */
export function unreachable(value: never): never {
  throw new Error(`unhandled variant: ${JSON.stringify(value)}`);
}

export const multipleChoice = (
  prompt: string,
  options: readonly string[],
  correct: number,
): Question => ({ prompt, kind: { type: 'multipleChoice', options, correct } });

export const trueFalse = (prompt: string, correct: boolean): Question => ({
  prompt,
  kind: { type: 'trueFalse', correct },
});

export const fillInGap = (prompt: string, ...accepted: readonly string[]): Question => ({
  prompt,
  kind: { type: 'fillInGap', accepted },
});

export function label(kind: QuestionKind): string {
  switch (kind.type) {
    case 'multipleChoice':
      return 'multiple choice';
    case 'trueFalse':
      return 'true / false';
    case 'fillInGap':
      return 'fill in the gap';
    default:
      return unreachable(kind);
  }
}

/**
 * Levels the playing field between what a student typed and what is expected:
 * trims, lowercases, collapses runs of whitespace and drops trailing sentence
 * punctuation.
 *
 * `" Smart  Contract. "` and `"smart contract"` are the same answer, because
 * marking somebody wrong over a stray full stop is a bug, not rigour.
 */
export function normalise(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:]+$/, '')
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .join(' ');
}

/**
 * Marks one answer.
 *
 * A shape mismatch — a boolean answer to a multiple-choice question — is
 * simply wrong rather than an error. The CLI can only produce matching shapes,
 * so that arm exists to keep the function total.
 */
export function isCorrect(question: Question, answer: Answer): boolean {
  const { kind } = question;
  switch (kind.type) {
    case 'multipleChoice':
      return answer.type === 'choice' && answer.index === kind.correct;
    case 'trueFalse':
      return answer.type === 'bool' && answer.value === kind.correct;
    case 'fillInGap': {
      if (answer.type !== 'text') return false;
      const given = normalise(answer.value);
      return given.length > 0 && kind.accepted.some((a) => normalise(a) === given);
    }
    default:
      return unreachable(kind);
  }
}

/** The right answer as plain text. Staff-facing. */
export function expectedAnswer(question: Question): string {
  const { kind } = question;
  switch (kind.type) {
    case 'multipleChoice':
      return kind.options[kind.correct] ?? '(none)';
    case 'trueFalse':
      return String(kind.correct);
    case 'fillInGap':
      return kind.accepted[0] ?? '(none)';
    default:
      return unreachable(kind);
  }
}
