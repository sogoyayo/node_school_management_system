import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  IdParseError,
  courseCode,
  managerId,
  parseManagerId,
  parseSchoolCode,
  parseStudentId,
  parseTeacherId,
  schoolCode,
  studentId,
  teacherId,
} from '../src/domain/ids.js';
import {
  expectedAnswer,
  fillInGap,
  isCorrect,
  label,
  multipleChoice,
  normalise,
  trueFalse,
  unreachable,
  type Answer,
  type QuestionKind,
} from '../src/domain/question.js';
import { code } from './fixtures.js';

describe('Typed identifiers', () => {
  it('renders with zero padding', () => {
    assert.equal(teacherId(1), 'TCH-001');
    assert.equal(studentId(42), 'STU-042');
    assert.equal(managerId(7), 'MGR-007');
    assert.equal(schoolCode(7314), 'WEB3-7314');
  });

  it('renders numbers wider than the pad', () => {
    assert.equal(teacherId(1234), 'TCH-1234');
  });

  it('round-trips through render and parse', () => {
    for (const n of [0, 1, 9, 10, 999, 1000, 65535]) {
      assert.equal(parseStudentId(studentId(n)), studentId(n));
    }
  });

  it('parses case-insensitively and trims', () => {
    assert.equal(parseTeacherId('  tch-005 '), teacherId(5));
  });

  it('rejects the wrong prefix — a student ID is not a teacher ID', () => {
    assert.throws(() => parseTeacherId('STU-001'), IdParseError);
  });

  for (const raw of ['', '   ', 'TCH001', 'TCH-', 'TCH-abc', 'TCH-1a', 'TCH--1']) {
    it(`rejects the malformed ID ${JSON.stringify(raw)}`, () => {
      assert.throws(() => parseTeacherId(raw), IdParseError);
    });
  }

  it('rejects numbers too large for their kind', () => {
    assert.throws(() => parseSchoolCode('WEB3-70000'), IdParseError);
  });

  it('parses each kind through its own prefix', () => {
    assert.equal(parseManagerId('MGR-003'), managerId(3));
    assert.equal(parseSchoolCode('web3-7314'), schoolCode(7314));
    assert.equal(parseStudentId('STU-042'), studentId(42));
    assert.throws(() => parseManagerId('TCH-003'), IdParseError);
  });

  it('compares by value, so Map keys work', () => {
    const seen = new Map<string, number>();
    seen.set(teacherId(1), 1);
    assert.equal(seen.get(teacherId(1)), 1, 'a rebuilt ID finds the same entry');
    assert.equal(seen.get(studentId(1)), undefined, 'a different kind does not collide');
  });

  it('pads inside a template, keeping table columns aligned', () => {
    assert.equal(`[${teacherId(1).padEnd(10)}]`, '[TCH-001   ]');
    assert.equal(`[${code('RUST').padEnd(9)}]`, '[RUST     ]');
    assert.equal(`[${code('SOLIDITY').padEnd(9)}]`, '[SOLIDITY ]');
  });

  it('normalises course codes to uppercase', () => {
    assert.equal(courseCode(' rust '), 'RUST');
    assert.equal(courseCode('solidity'), 'SOLIDITY');
  });

  for (const raw of ['R', '', 'THIRTEENCHARS', 'WEB 3', 'RUST-101']) {
    it(`rejects the course code ${JSON.stringify(raw)}`, () => {
      assert.throws(() => courseCode(raw), IdParseError);
    });
  }

  for (const raw of ['RU', 'TWELVECHARSX', 'WEB2']) {
    it(`accepts the boundary course code ${raw}`, () => {
      assert.equal(courseCode(raw), raw.toUpperCase());
    });
  }
});

describe('Questions and marking', () => {
  const mcq = () =>
    multipleChoice('Which keyword makes a binding mutable?', ['let', 'mut', 'var', 'const'], 1);
  const tf = (correct: boolean) => trueFalse('statement', correct);
  const gap = (...accepted: string[]) => fillInGap('a smart ___', ...accepted);

  const choice = (index: number): Answer => ({ type: 'choice', index });
  const bool = (value: boolean): Answer => ({ type: 'bool', value });
  const text = (value: string): Answer => ({ type: 'text', value });

  it('marks the right multiple-choice index', () => {
    assert.equal(isCorrect(mcq(), choice(1)), true);
    assert.equal(isCorrect(mcq(), choice(0)), false);
  });

  it('treats an index beyond the options as wrong, not a crash', () => {
    assert.equal(isCorrect(mcq(), choice(99)), false);
  });

  it('marks true/false both ways', () => {
    assert.equal(isCorrect(tf(false), bool(false)), true);
    assert.equal(isCorrect(tf(false), bool(true)), false);
    assert.equal(isCorrect(tf(true), bool(true)), true);
  });

  it('accepts any listed gap spelling', () => {
    const question = gap('contract', 'smart contract');
    assert.equal(isCorrect(question, text('contract')), true);
    assert.equal(isCorrect(question, text('smart contract')), true);
  });

  for (const typed of ['Contract', '  CONTRACT  ', 'contract.', 'contract!', 'Smart   Contract']) {
    it(`accepts the loosely typed gap answer ${JSON.stringify(typed)}`, () => {
      assert.equal(isCorrect(gap('contract', 'smart contract'), text(typed)), true);
    });
  }

  it('rejects a genuinely wrong gap answer', () => {
    assert.equal(isCorrect(gap('contract'), text('token')), false);
  });

  for (const typed of ['', '   ', '...']) {
    it(`rejects the empty gap answer ${JSON.stringify(typed)}`, () => {
      assert.equal(isCorrect(gap('contract'), text(typed)), false);
    });
  }

  it('treats a mismatched answer shape as wrong rather than an error', () => {
    assert.equal(isCorrect(mcq(), bool(true)), false);
    assert.equal(isCorrect(mcq(), text('mut')), false);
    assert.equal(isCorrect(tf(true), choice(0)), false);
    assert.equal(isCorrect(gap('contract'), choice(0)), false);
  });

  it('normalises exactly as promised', () => {
    assert.equal(normalise('  Smart   Contract.  '), 'smart contract');
    assert.equal(normalise('REST'), 'rest');
    assert.equal(normalise('a\tb\nc'), 'a b c');
    assert.equal(normalise('...'), '');
    assert.equal(normalise(''), '');
  });

  it('renders the expected answer per kind', () => {
    assert.equal(expectedAnswer(mcq()), 'mut');
    assert.equal(expectedAnswer(tf(false)), 'false');
    assert.equal(expectedAnswer(gap('contract')), 'contract');
  });

  it('survives a malformed question', () => {
    assert.equal(expectedAnswer(multipleChoice('?', ['a'], 9)), '(none)');
    assert.equal(expectedAnswer(fillInGap('?')), '(none)');
    assert.equal(isCorrect(fillInGap('?'), text('anything')), false);
  });

  it('labels each kind stably', () => {
    assert.equal(label(mcq().kind), 'multiple choice');
    assert.equal(label(tf(true).kind), 'true / false');
    assert.equal(label(gap('x').kind), 'fill in the gap');
  });

  it('refuses a kind it does not know rather than guessing', () => {
    // Only reachable if somebody adds a variant and forgets a switch. That is
    // a compile error first; this proves it is a loud failure second.
    const rogue = { type: 'essay' } as unknown as QuestionKind;
    const question = { prompt: 'why?', kind: rogue };

    assert.throws(() => label(rogue), /unhandled variant/);
    assert.throws(() => expectedAnswer(question), /unhandled variant/);
    assert.throws(() => isCorrect(question, { type: 'text', value: 'x' }), /unhandled variant/);
    assert.throws(() => unreachable(rogue as never), /essay/);
  });
});
