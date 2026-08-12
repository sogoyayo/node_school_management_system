#!/usr/bin/env node
/**
 * Entry point. Everything of substance lives in {@link gate} so the
 * interactive flow stays reachable from the tests.
 */

import { gate } from './app.js';
import { StdinLines, StdoutOutput } from './cli/io.js';
import { Term } from './cli/term.js';
import { AppError, InputClosed } from './errors.js';
import { makeServices } from './services/impl.js';
import { Registry } from './store.js';

function main(): number {
  const out = new StdoutOutput();
  const term = new Term(new StdinLines(), out);

  try {
    gate(term, makeServices(new Registry()));
    return 0;
  } catch (problem) {
    if (problem instanceof InputClosed) {
      // Ctrl-D, or piped input running out, is an ordinary way to leave.
      out.write('\nInput closed — goodbye.\n');
      return 0;
    }
    if (problem instanceof AppError) {
      out.write(`\nStopped: ${problem.message}\n`);
      return 1;
    }
    throw problem;
  }
}

process.exitCode = main();
