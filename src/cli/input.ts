/**
 * Validated, EOF-safe terminal input.
 *
 * Everything the user types enters the program through this module, which
 * takes {@link Lines}/{@link Output} rather than reaching for stdin — that is
 * what lets the tests drive it with canned input and assert on the behaviour
 * that would otherwise hang a terminal.
 *
 * Two structural guards live here:
 *
 * - `readLine()` returning `null` means EOF. Treating that as "empty input" is
 *   the classic way a prompt loop spins forever; here it becomes
 *   {@link InputClosed} and unwinds cleanly.
 * - Every loop is bounded by {@link MAX_ATTEMPTS}. If a validator is ever
 *   written so that nothing can satisfy it, the program reports that instead
 *   of hanging.
 */

import { InputClosed, TooManyRetries } from '../errors.js';
import type { Validator } from '../domain/validation.js';
import type { Lines, Output } from './io.js';

/**
 * Ceiling on re-prompts for a single field. Generous for a human, fatal for an
 * infinite loop.
 */
export const MAX_ATTEMPTS = 100;

/**
 * Reads one line, or throws if input has ended.
 *
 * A read error is treated exactly like EOF — from the caller's point of view
 * there is no meaningful difference, and both must end the loop.
 */
export function readLine(lines: Lines): string {
  let line: string | null;
  try {
    line = lines.readLine();
  } catch {
    throw new InputClosed();
  }
  if (line === null) throw new InputClosed();
  return line;
}

/** A failed write means the terminal is gone; there is nowhere left to report. */
export function emit(out: Output, text: string): void {
  try {
    out.write(text);
  } catch {
    throw new InputClosed();
  }
}

const labelled = (label: string): string => `${label.padEnd(20)}> `;

/** Prompts until the input parses *and* satisfies `validate`. */
export function promptParse<T>(
  lines: Lines,
  out: Output,
  label: string,
  parse: (raw: string) => T,
  validate?: (value: T) => string | null,
): T {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    emit(out, labelled(label));
    const raw = readLine(lines).trim();

    if (raw.length === 0) {
      emit(out, '  ! this field is required\n');
      continue;
    }

    let parsed: T;
    try {
      parsed = parse(raw);
    } catch (problem) {
      if (problem instanceof InputClosed) throw problem;
      emit(out, `  ! ${(problem as Error).message}\n`);
      continue;
    }

    const message = validate?.(parsed) ?? null;
    if (message === null) return parsed;
    emit(out, `  ! ${message}\n`);
  }
  throw new TooManyRetries(label, MAX_ATTEMPTS);
}

/** Prompts for free text subject to a validator. */
export const promptText = (
  lines: Lines,
  out: Output,
  label: string,
  validate?: Validator,
): string => promptParse(lines, out, label, (raw) => raw, validate);

/**
 * Prompts for free text, allowing an empty response (returned as `null`).
 * Used where blank genuinely means something.
 */
export function promptOptional(lines: Lines, out: Output, label: string): string | null {
  emit(out, labelled(label));
  const raw = readLine(lines).trim();
  return raw.length === 0 ? null : raw;
}

/**
 * Prompts for an integer in `low..high` inclusive. Bounds are checked here so
 * no caller ever indexes a list with a number a human typed.
 */
export const promptInt = (
  lines: Lines,
  out: Output,
  label: string,
  low: number,
  high: number,
): number =>
  promptParse(
    lines,
    out,
    label,
    (raw) => {
      if (!/^-?\d+$/.test(raw)) throw new Error('that is not a whole number');
      return Number(raw);
    },
    (value) =>
      value >= low && value <= high ? null : `choose a number between ${low} and ${high}`,
  );

/** Prompts for a menu selection in `0..max`, where 0 means back. */
export const promptChoice = (lines: Lines, out: Output, label: string, max: number): number =>
  promptInt(lines, out, label, 0, max);

/** Yes/no prompt. Accepts `y`, `yes`, `n`, `no` in any case. */
export function confirm(lines: Lines, out: Output, label: string): boolean {
  const answer = promptText(lines, out, label, (value) =>
    ['y', 'yes', 'n', 'no'].includes(value.toLowerCase())
      ? null
      : 'please answer y or n',
  );
  return ['y', 'yes'].includes(answer.toLowerCase());
}
