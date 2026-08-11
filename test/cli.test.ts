import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { courseCode, parseStudentId, studentId } from '../src/domain/ids.js';
import { personName } from '../src/domain/validation.js';
import { AppError, InputClosed, NotEnrolled, TooManyRetries } from '../src/errors.js';
import { FailingLines, FailingOutput, StringLines, StringOutput } from '../src/cli/io.js';
import * as input from '../src/cli/input.js';
import { code, console_ } from './fixtures.js';

describe('Reading lines', () => {
  it('hands back lines in order, then reports the end', () => {
    const lines = new StringLines('one\ntwo\n');
    assert.equal(lines.readLine(), 'one');
    assert.equal(lines.readLine(), 'two');
    assert.equal(lines.readLine(), null);
    assert.equal(lines.readLine(), null, 'and keeps reporting it');
  });

  it('treats a missing trailing newline as a final line', () => {
    const lines = new StringLines('only');
    assert.equal(lines.readLine(), 'only');
    assert.equal(lines.readLine(), null);
  });

  it('keeps blank lines the user actually typed', () => {
    const lines = new StringLines('\n\nx\n');
    assert.equal(lines.readLine(), '');
    assert.equal(lines.readLine(), '');
    assert.equal(lines.readLine(), 'x');
  });

  it('reports empty input as ended immediately', () => {
    assert.equal(new StringLines('').readLine(), null);
  });

  it('collects everything written to it', () => {
    const out = new StringOutput();
    out.write('a');
    out.write('b\n');
    assert.equal(out.shown, 'ab\n');
    assert.equal(new StringOutput().shown, '');
  });
});

describe('Reading the real stdin', () => {
  /**
   * Run in a child process, because {@link StdinLines} reads file descriptor 0
   * directly — there is no way to fake that in-process, and asserting about it
   * from a distance would prove nothing about the reader the program ships.
   */
  const echo = (input: string) =>
    spawnSync(process.execPath, [fileURLToPath(new URL('./stdin-child.js', import.meta.url))], {
      input,
      encoding: 'utf8',
    });

  it('reads piped lines in order and reports the end', () => {
    const run = echo('one\ntwo\nthree\n');
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, '[one]\n[two]\n[three]\nended\n');
  });

  it('treats a missing trailing newline as a final line', () => {
    assert.equal(echo('only').stdout, '[only]\nended\n');
  });

  it('reports empty input as ended without hanging', () => {
    assert.equal(echo('').stdout, 'ended\n');
  });

  it('handles input larger than one read buffer', () => {
    const many = Array.from({ length: 500 }, (_, i) => `line ${i}`);
    const run = echo(`${many.join('\n')}\n`);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout, `${many.map((l) => `[${l}]`).join('\n')}\nended\n`);
  });

  it('keeps blank lines and multi-byte characters intact', () => {
    assert.equal(echo('\n Adá — Obí \n').stdout, '[]\n[ Adá — Obí ]\nended\n');
  });
});

describe('Prompting', () => {
  const term = (text: string) => {
    const out = new StringOutput();
    return { lines: new StringLines(text), out };
  };

  it('returns the trimmed answer and shows the label', () => {
    const { lines, out } = term('  Ada Obi  \n');
    assert.equal(input.promptText(lines, out, 'Full name'), 'Ada Obi');
    assert.match(out.shown, /Full name\s+> /);
  });

  it('re-prompts on a blank line, then accepts the next answer', () => {
    const { lines, out } = term('\n   \nAda Obi\n');
    assert.equal(input.promptText(lines, out, 'Full name'), 'Ada Obi');
    assert.equal(out.shown.split('this field is required').length - 1, 2);
  });

  it('re-prompts with the validator’s own message', () => {
    const { lines, out } = term('A\nAda Obi\n');
    assert.equal(input.promptText(lines, out, 'Full name', personName), 'Ada Obi');
    assert.match(out.shown, /! name must be 2-50 characters/);
  });

  it('re-prompts with the parser’s own message', () => {
    const { lines, out } = term('nonsense\nSTU-007\n');
    assert.equal(input.promptParse(lines, out, 'Student', parseStudentId), studentId(7));
    assert.match(out.shown, /! expected an ID starting with STU-/);
  });

  it('throws InputClosed at end of input rather than looping', () => {
    const { lines, out } = term('');
    assert.throws(() => input.promptText(lines, out, 'Full name'), InputClosed);
  });

  it('throws InputClosed when input ends mid-retry', () => {
    const { lines, out } = term('\n');
    assert.throws(() => input.promptText(lines, out, 'Full name'), InputClosed);
  });

  it('throws InputClosed when the reader itself fails', () => {
    assert.throws(
      () => input.promptText(new FailingLines(), new StringOutput(), 'Full name'),
      InputClosed,
    );
    assert.throws(() => input.readLine(new FailingLines()), InputClosed);
  });

  it('throws InputClosed when the output has gone', () => {
    assert.throws(
      () => input.promptText(new StringLines('Ada Obi\n'), new FailingOutput(), 'Full name'),
      InputClosed,
    );
    assert.throws(() => input.emit(new FailingOutput(), 'x'), InputClosed);
  });

  it('gives up rather than hanging when nothing can satisfy the validator', () => {
    const endless = () => new StringLines('x\n'.repeat(input.MAX_ATTEMPTS + 5));
    const impossible = () =>
      input.promptText(endless(), new StringOutput(), 'Field', () => 'never good');

    assert.throws(impossible, TooManyRetries);
    assert.throws(impossible, new RegExp(String(input.MAX_ATTEMPTS)));
  });

  it('bounds the retry loop, so a broken validator fails loudly', () => {
    assert.equal(input.MAX_ATTEMPTS, 100);
  });

  describe('optional text', () => {
    it('returns null for a blank answer', () => {
      const { lines, out } = term('\n');
      assert.equal(input.promptOptional(lines, out, 'Nickname'), null);
    });

    it('returns the trimmed answer otherwise', () => {
      const { lines, out } = term('  Ada  \n');
      assert.equal(input.promptOptional(lines, out, 'Nickname'), 'Ada');
    });

    it('still ends cleanly at EOF', () => {
      const { lines, out } = term('');
      assert.throws(() => input.promptOptional(lines, out, 'Nickname'), InputClosed);
    });
  });

  describe('whole numbers', () => {
    for (const raw of ['abc', '1.5', '', ' ', '1e3', '--1']) {
      it(`re-prompts on ${JSON.stringify(raw)}`, () => {
        const { lines, out } = term(`${raw}\n3\n`);
        assert.equal(input.promptInt(lines, out, 'Pick', 1, 5), 3);
      });
    }

    it('accepts both bounds and refuses just outside them', () => {
      for (const [typed, expected] of [
        ['1\n', 1],
        ['5\n', 5],
        ['0\n5\n', 5],
        ['6\n5\n', 5],
        ['-1\n5\n', 5],
      ] as const) {
        const { lines, out } = term(typed);
        assert.equal(input.promptInt(lines, out, 'Pick', 1, 5), expected);
      }
    });

    it('names the range it wants', () => {
      const { lines, out } = term('9\n3\n');
      input.promptInt(lines, out, 'Pick', 1, 5);
      assert.match(out.shown, /choose a number between 1 and 5/);
    });

    it('lets a menu choice be zero for "back"', () => {
      const { lines, out } = term('0\n');
      assert.equal(input.promptChoice(lines, out, 'select', 4), 0);
    });

    it('refuses a menu choice past the last item', () => {
      const { lines, out } = term('5\n4\n');
      assert.equal(input.promptChoice(lines, out, 'select', 4), 4);
    });
  });

  describe('yes or no', () => {
    for (const [typed, expected] of [
      ['y', true], ['Y', true], ['yes', true], ['YES', true],
      ['n', false], ['N', false], ['no', false], ['No', false],
    ] as const) {
      it(`reads ${typed} as ${expected}`, () => {
        const { lines, out } = term(`${typed}\n`);
        assert.equal(input.confirm(lines, out, 'Sure?'), expected);
      });
    }

    it('re-prompts on anything else', () => {
      const { lines, out } = term('maybe\ny\n');
      assert.equal(input.confirm(lines, out, 'Sure?'), true);
      assert.match(out.shown, /please answer y or n/);
    });
  });
});

describe('The terminal handle', () => {
  it('writes what it is told', () => {
    const { term, out } = console_('');
    term.say('hello\n');
    assert.equal(out.shown, 'hello\n');
  });

  it('forwards each kind of prompt', () => {
    const { term } = console_('Ada Obi\n\n3\ny\nRUST\n');
    assert.equal(term.askText('Name'), 'Ada Obi');
    assert.equal(term.askOptional('Nickname'), null);
    assert.equal(term.askInt('Pick', 1, 5), 3);
    assert.equal(term.askConfirm('Sure?'), true);
    assert.equal(term.ask('Course', courseCode), code('RUST'));
  });

  describe('picking from a list', () => {
    const options = [
      { label: 'Rust', value: code('RUST') },
      { label: 'Web3', value: code('WEB3') },
    ];

    it('numbers the items and returns the chosen one', () => {
      const { term, out } = console_('2\n');
      assert.equal(term.pick('Courses', options), code('WEB3'));
      assert.match(out.shown, /1\) Rust/);
      assert.match(out.shown, /2\) Web3/);
      assert.match(out.shown, /0\) cancel/);
    });

    it('returns null when the user cancels', () => {
      const { term } = console_('0\n');
      assert.equal(term.pick('Courses', options), null);
    });

    it('says so, and asks nothing, when there is nothing to pick', () => {
      const { term, out } = console_('');
      assert.equal(term.pick('Courses', []), null);
      assert.equal(out.shown, '  (nothing to choose from)\n');
    });

    it('refuses an index past the last item', () => {
      const { term, out } = console_('3\n1\n');
      assert.equal(term.pick('Courses', options), code('RUST'));
      assert.match(out.shown, /choose a number between 0 and 2/);
    });
  });

  describe('reporting a refusal', () => {
    it('returns the value when the action succeeds', () => {
      const { term, out } = console_('');
      assert.equal(term.report(() => 42), 42);
      assert.equal(out.shown, '');
    });

    it('shows an application error and carries on', () => {
      const { term, out } = console_('');
      assert.equal(
        term.report(() => {
          throw new NotEnrolled(studentId(1), code('RUST'));
        }),
        null,
      );
      assert.match(out.shown, /x STU-001 is not enrolled in RUST/);
    });

    it('re-throws a closed terminal rather than printing to it', () => {
      const { term } = console_('');
      assert.throws(
        () =>
          term.report(() => {
            throw new InputClosed();
          }),
        InputClosed,
      );
      assert.throws(
        () =>
          term.report(() => {
            throw new TooManyRetries('Field', 100);
          }),
        TooManyRetries,
      );
    });

    it('re-throws anything that is not an application error', () => {
      const { term } = console_('');
      assert.throws(
        () =>
          term.report(() => {
            throw new TypeError('a real bug');
          }),
        TypeError,
      );
    });

    it('reports whether a void action ran', () => {
      const { term } = console_('');
      assert.equal(
        term.reportDone(() => {}),
        true,
      );
      assert.equal(
        term.reportDone(() => {
          throw new AppError('refused');
        }),
        false,
      );
    });
  });
});
