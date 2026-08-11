/**
 * Driven by `cli.test.ts` as a child process, so the real stdin reader and
 * stdout writer are exercised against actual file descriptors rather than
 * being asserted about from a distance.
 *
 * Echoes each line back in brackets, then reports how input ended.
 */

import { StdinLines, StdoutOutput } from '../src/cli/io.js';

const lines = new StdinLines();
const out = new StdoutOutput();

for (;;) {
  const line = lines.readLine();
  if (line === null) break;
  out.write(`[${line}]\n`);
}

// A second read past the end must still say "ended", not hang or throw.
out.write(lines.readLine() === null ? 'ended\n' : 'unexpected\n');
