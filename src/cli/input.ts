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

import { InputClosed } from '../errors.js';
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
