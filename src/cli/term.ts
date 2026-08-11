/**
 * The terminal handle every portal is given.
 *
 * Bundles the reader and writer so portals take one object instead of
 * threading two around, while staying general enough to drive the whole
 * interactive surface from a string in a test.
 */

import type { Validator } from '../domain/validation.js';
import { AppError, InputClosed, TooManyRetries } from '../errors.js';
import * as input from './input.js';
import type { Lines, Output } from './io.js';

export interface Option<T> {
  readonly label: string;
  readonly value: T;
}

export class Term {
  constructor(
    private readonly lines: Lines,
    private readonly out: Output,
  ) {}

  say(text: string): void {
    input.emit(this.out, text);
  }

  ask<T>(label: string, parse: (raw: string) => T, validate?: (value: T) => string | null): T {
    return input.promptParse(this.lines, this.out, label, parse, validate);
  }

  askText(label: string, validate?: Validator): string {
    return input.promptText(this.lines, this.out, label, validate);
  }

  askOptional(label: string): string | null {
    return input.promptOptional(this.lines, this.out, label);
  }

  askInt(label: string, low: number, high: number): number {
    return input.promptInt(this.lines, this.out, label, low, high);
  }

  askChoice(label: string, max: number): number {
    return input.promptChoice(this.lines, this.out, label, max);
  }

  askConfirm(label: string): boolean {
    return input.confirm(this.lines, this.out, label);
  }

  /**
   * Prints a numbered list and returns the chosen value, or `null` for the
   * always-present cancel option.
   *
   * Every list in the program goes through here, so indices are bounds checked
   * in exactly one place.
   */
  pick<T>(title: string, items: readonly Option<T>[]): T | null {
    if (items.length === 0) {
      this.say('  (nothing to choose from)\n');
      return null;
    }
    this.say(`\n${title}\n`);
    items.forEach((item, i) => this.say(`  ${i + 1}) ${item.label}\n`));
    this.say('  0) cancel\n');

    const choice = this.askChoice('select', items.length);
    return choice === 0 ? null : (items[choice - 1] as Option<T>).value;
  }

  /**
   * Runs `action`, showing a service refusal and carrying on.
   *
   * Input failures are re-thrown instead: if the terminal has gone away there
   * is no point printing to it, and a bounded-retry failure means a bug worth
   * surfacing rather than swallowing.
   */
  report<T>(action: () => T): T | null {
    try {
      return action();
    } catch (problem) {
      if (problem instanceof InputClosed || problem instanceof TooManyRetries) throw problem;
      if (problem instanceof AppError) {
        this.say(`  x ${problem.message}\n`);
        return null;
      }
      throw problem;
    }
  }

  /** Void-returning variant: reports `true` when the action ran. */
  reportDone(action: () => void): boolean {
    return (
      this.report(() => {
        action();
        return true as const;
      }) === true
    );
  }
}
