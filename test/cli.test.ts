import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import { makeCourse } from '../src/domain/course.js';
import { band, buildTemplate, defaultScale, topLetter } from '../src/domain/grade.js';
import { courseCode, parseStudentId, studentId, teacherId } from '../src/domain/ids.js';
import {
  fillInGap,
  multipleChoice,
  trueFalse,
  type QuestionKind,
} from '../src/domain/question.js';
import { personName } from '../src/domain/validation.js';
import { AppError, InputClosed, NotEnrolled, TooManyRetries } from '../src/errors.js';
import {
  FailingLines,
  FailingOutput,
  StringLines,
  StringOutput,
} from '../src/cli/io.js';
import * as input from '../src/cli/input.js';
import * as render from '../src/cli/render.js';
import type { CourseResult, QuizOutcome, StudentReport } from '../src/services/types.js';
import { code, console_, newSchool, services, sit, studentIn, teacherFor } from './fixtures.js';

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

describe('Rendering', () => {
  it('draws a rule of the same width whatever the title', () => {
    const widths = ['Courses', 'A', 'Grading templates'].map((t) => render.rule(t).trim().length);
    assert.equal(new Set(widths).size, 1, 'rules do not line up');
    assert.equal(widths[0], 48);
    assert.ok(render.rule('a'.repeat(60)).includes('a'.repeat(60)), 'a long title is not cut');
  });

  it('lines up course rows whatever the code length', () => {
    const short = render.courseLine(makeCourse(code('GO'), 'Go', []));
    const long = render.courseLine(makeCourse(code('SOLIDITY'), 'Solidity', []));
    assert.equal(short.indexOf('Go'), long.indexOf('Solidity'));
  });

  it('shows a course’s state and teacher', () => {
    const open = makeCourse(code('RUST'), 'Rust', Array.from({ length: 10 }, () => trueFalse('s', true)));
    assert.match(render.courseLine(open), /10 questions/);
    assert.match(render.courseLine(open), /unassigned/);

    open.teacher = teacherId(1);
    assert.match(render.courseLine(open), /TCH-001/);

    const draft = makeCourse(code('COBOL'), 'COBOL', [trueFalse('s', true)]);
    assert.match(render.courseLine(draft), /draft, 1\/10 questions/);
  });

  describe('quiz feedback', () => {
    const question = multipleChoice('Which keyword?', ['let', 'mut'], 1);

    it('ticks a correct answer', () => {
      const shown = render.verdict(question, { type: 'choice', index: 1 });
      assert.ok(shown.includes(render.TICK));
      assert.match(shown, /Correct answer/);
    });

    it('crosses a wrong answer', () => {
      const shown = render.verdict(question, { type: 'choice', index: 0 });
      assert.ok(shown.includes(render.CROSS));
      assert.match(shown, /Incorrect answer/);
    });

    it('never leaks the right answer to the student', () => {
      const gap = fillInGap('a smart ___', 'contract');
      for (const shown of [
        render.verdict(question, { type: 'choice', index: 0 }),
        render.verdict(gap, { type: 'text', value: 'token' }),
        render.verdict(trueFalse('s', true), { type: 'bool', value: false }),
      ]) {
        assert.doesNotMatch(shown, /mut|contract|true/i, shown);
      }
    });
  });

  describe('the staff answer key', () => {
    it('numbers a multiple-choice answer as the student saw it', () => {
      assert.equal(render.correctAnswer(multipleChoice('?', ['let', 'mut'], 1)), '2) mut');
    });

    it('renders a true/false answer', () => {
      assert.equal(render.correctAnswer(trueFalse('?', false)), 'false');
    });

    it('lists the alternative gap spellings', () => {
      assert.equal(render.correctAnswer(fillInGap('?', 'NFT')), 'NFT');
      assert.equal(
        render.correctAnswer(fillInGap('?', 'NFT', 'non-fungible token')),
        'NFT   (also accepted: non-fungible token)',
      );
    });

    it('says so rather than crashing on a malformed question', () => {
      assert.equal(render.correctAnswer(multipleChoice('?', ['a'], 9)), '(none)');
      assert.equal(render.correctAnswer(fillInGap('?')), '(none)');
    });

    it('refuses a question kind it does not know', () => {
      const rogue = { prompt: 'why?', kind: { type: 'essay' } as unknown as QuestionKind };
      assert.throws(() => render.correctAnswer(rogue), /unhandled variant/);
    });
  });

  describe('closing advice', () => {
    const outcome = (over: Partial<QuizOutcome>): QuizOutcome => ({
      attemptNumber: 1,
      score: 70,
      letter: 'C',
      label: 'Credit',
      passMark: 50,
      passed: true,
      previousScore: null,
      bestScore: 70,
      graduationRevoked: false,
      ...over,
    });

    it('encourages a retake below the pass mark, with both numbers', () => {
      const shown = render.retakeAdvice(
        outcome({ score: 30, letter: 'F', passed: false }),
        'A',
      );
      assert.match(shown, /scored 30, below the pass mark of 50/);
      assert.match(shown, /retake this quiz as many times as you need/);
    });

    it('tells a passing student they may still improve', () => {
      const shown = render.retakeAdvice(outcome({}), 'A');
      assert.match(shown, /passed with 70 \(C, Credit\)/);
      assert.match(shown, /Think you can do better/);
      assert.match(shown, /latest attempt always replaces the last/);
    });

    it('tells a top scorer there is nothing left to gain', () => {
      const shown = render.retakeAdvice(outcome({ score: 100, letter: 'A', label: 'Excellent' }), 'A');
      assert.match(shown, /Outstanding/);
      assert.match(shown, /nothing left to gain/);
    });

    it('treats an unknown top letter as an ordinary pass', () => {
      assert.match(render.retakeAdvice(outcome({}), null), /Think you can do better/);
    });

    it('keys the tiers off the course’s own scale', () => {
      const strict = buildTemplate([band('P', 'Pass', 80, 100), band('F', 'Fail', 0, 79)], 80);
      const shown = render.retakeAdvice(
        outcome({ score: 70, letter: 'F', label: 'Fail', passMark: 80, passed: false }),
        topLetter(strict),
      );
      assert.match(shown, /below the pass mark of 80/);
    });

    it('warns every retake tier that a worse attempt still counts', () => {
      for (const advice of [
        render.retakeAdvice(outcome({ score: 30, passed: false }), 'A'),
        render.retakeAdvice(outcome({}), 'A'),
        render.retakeAdvice(outcome({ letter: 'A' }), 'A'),
      ]) {
        assert.match(advice, /replaces (this|the last)/);
      }
    });
  });

  it('shows a school profile with its counts', () => {
    const svc = services();
    const at = newSchool(svc);
    teacherFor(svc, at, 'RUST', 'Bola Ade');
    studentIn(svc, at, 'Dami Ola', ['RUST']);

    const shown = render.schoolProfile(svc.store.school(at));
    assert.match(shown, /Web3 Academy/);
    assert.match(shown, /Ada Obi \(MGR-001\)/);
    assert.match(shown, /courses\s+5\s+teachers 1\s+students 1/);
  });

  it('shows a grading scale highest band first, with the pass mark', () => {
    const shown = render.gradingTable(defaultScale());
    const lines = shown.trimEnd().split('\n');
    assert.match(lines[0] ?? '', /^\s+A\s+90-100/);
    assert.match(lines.at(-1) ?? '', /pass mark: 50/);
    assert.equal(lines.length, 7);
  });

  describe('result lines', () => {
    const result = (over: Partial<CourseResult>): CourseResult => ({
      course: code('RUST'),
      title: 'Rust Programming',
      teacher: null,
      attempts: 1,
      score: 70,
      best: 70,
      letter: 'C',
      label: 'Credit',
      passMark: 50,
      passed: true,
      graduated: false,
      ...over,
    });

    it('shows a dash where there is no score', () => {
      const shown = render.resultLine(
        result({ attempts: 0, score: null, best: null, letter: null, label: null, passed: false }),
      );
      assert.match(shown, /- \(-\)/);
      assert.match(shown, /not sat/);
    });

    it('names each standing', () => {
      assert.match(render.resultLine(result({ graduated: true })), /GRADUATED/);
      assert.match(render.resultLine(result({})), /passed, awaiting clearance/);
      assert.match(render.resultLine(result({ score: 30, passed: false })), /failed/);
    });

    it('lines up columns across different codes and scores', () => {
      const a = render.resultLine(result({ course: code('RUST'), score: 5 }));
      const b = render.resultLine(result({ course: code('SOLIDITY'), score: 100 }));
      assert.equal(a.indexOf('attempts'), b.indexOf('attempts'));
    });
  });

  describe('student reports', () => {
    const report = (over: Partial<StudentReport>): StudentReport => ({
      student: studentId(1),
      name: 'Dami Ola',
      results: [],
      graduated: false,
      outstanding: [],
      ...over,
    });

    it('announces a graduate', () => {
      const shown = render.studentReport(report({ graduated: true }));
      assert.match(shown, /Dami Ola \(STU-001\)/);
      assert.match(shown, /\*\* GRADUATED from this school \*\*/);
    });

    it('lists every reason a student has not graduated', () => {
      const shown = render.studentReport(
        report({ outstanding: ['RUST — quiz not sat yet', 'WEB3 — scored 20'] }),
      );
      assert.match(shown, /Not yet graduated/);
      assert.match(shown, /- RUST — quiz not sat yet/);
      assert.match(shown, /- WEB3 — scored 20/);
    });

    it('renders a real report end to end', () => {
      const svc = services();
      const at = newSchool(svc);
      const teacher = teacherFor(svc, at, 'RUST', 'Bola Ade');
      const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
      sit(svc, at, student, 'RUST', 8);
      svc.marking.markGraduated(at, teacher, student, code('RUST'));

      const shown = render.studentReport(svc.reporting.studentReport(at, student));
      assert.match(shown, /RUST/);
      assert.match(shown, /80 \(B\)/);
      assert.match(shown, /GRADUATED/);
    });
  });

  it('draws a banner of even width', () => {
    const lines = render.BANNER.trimEnd().split('\n');
    assert.equal(lines.length, 3);
    assert.equal(new Set(lines.map((l) => l.length)).size, 1, 'every banner line is the same width');
  });
});
