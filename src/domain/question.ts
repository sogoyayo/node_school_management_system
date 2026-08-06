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
