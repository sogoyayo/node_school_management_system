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

import { readSync, writeSync } from 'node:fs';

/** Returns the next line, or `null` at end of input. */
export interface Lines {
  readLine(): string | null;
}

export interface Output {
  write(text: string): void;
}

/** Reads stdin one line at a time, buffering whatever a read hands back. */
export class StdinLines implements Lines {
  #buffer = '';
  #done = false;

  readLine(): string | null {
    for (;;) {
      const newline = this.#buffer.indexOf('\n');
      if (newline >= 0) {
        const line = this.#buffer.slice(0, newline);
        this.#buffer = this.#buffer.slice(newline + 1);
        return line;
      }
      if (this.#done) {
        if (this.#buffer.length === 0) return null;
        const line = this.#buffer;
        this.#buffer = '';
        return line;
      }

      const chunk = Buffer.alloc(1024);
      let read = 0;
      try {
        read = readSync(0, chunk, 0, chunk.length, null);
      } catch (problem) {
        // EAGAIN on a non-blocking tty means "nothing yet", not "finished".
        if ((problem as NodeJS.ErrnoException).code === 'EAGAIN') continue;
        read = 0;
      }
      if (read === 0) {
        this.#done = true;
      } else {
        this.#buffer += chunk.subarray(0, read).toString('utf8');
      }
    }
  }
}

/** Canned input, for tests. */
export class StringLines implements Lines {
  #lines: string[];
  #index = 0;

  constructor(text: string) {
    // A trailing newline should not produce a final empty line.
    this.#lines = text.length === 0 ? [] : text.replace(/\n$/, '').split('\n');
  }

  readLine(): string | null {
    return this.#index < this.#lines.length ? (this.#lines[this.#index++] as string) : null;
  }
}

/** A reader that fails rather than ending — a closed pty, say. */
export class FailingLines implements Lines {
  readLine(): string | null {
    throw new Error('terminal went away');
  }
}

export class StdoutOutput implements Output {
  write(text: string): void {
    writeSync(1, text);
  }
}

/** Collects output, for tests. */
export class StringOutput implements Output {
  #chunks: string[] = [];

  write(text: string): void {
    this.#chunks.push(text);
  }

  get shown(): string {
    return this.#chunks.join('');
  }
}

/** An output that fails, standing in for a terminal that has gone. */
export class FailingOutput implements Output {
  write(): void {
    throw new Error('pipe closed');
  }
}
