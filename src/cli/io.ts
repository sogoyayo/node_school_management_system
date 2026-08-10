/**
 * Synchronous line I/O.
 *
 * Node has no synchronous `readline`, and every other port in this family
 * reads a line and blocks. Rather than make the whole program `async` to work
 * around that, these two interfaces name what the CLI actually needs, and the
 * stdin implementation reads the file descriptor directly.
 *
 * The interfaces are also the test seam: {@link StringLines} feeds canned
 * input, so the behaviour that would otherwise hang a terminal is assertable.
 */

/** Returns the next line, or `null` at end of input. */
export interface Lines {
  readLine(): string | null;
}

export interface Output {
  write(text: string): void;
}
