import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  QUESTIONS_PER_COURSE,
  POINTS_PER_QUESTION,
  isOpen,
  makeCourse,
  score,
  state,
} from '../src/domain/course.js';
import {
  band,
  buildTemplate,
  contains,
  defaultScale,
  gradeFor,
  passed,
  topLetter,
  unreachableBands,
} from '../src/domain/grade.js';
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
  MAX_ENROLMENTS,
  addEnrolment,
  hasRoom,
  isEnrolledIn,
  makeStudent,
  removeEnrolment,
} from '../src/domain/people.js';
import { AttemptLog } from '../src/domain/attempt.js';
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
import * as validate from '../src/domain/validation.js';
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

describe('Grading scales', () => {
  const valid = () => [band('A', 'band', 50, 100), band('F', 'band', 0, 49)];

  it('has six bands and a pass mark of 50 by default', () => {
    const scale = defaultScale();
    assert.equal(scale.bands.length, 6);
    assert.equal(scale.passMark, 50);
  });

  for (const [score_, letter] of [
    [0, 'F'], [49, 'F'], [50, 'E'], [59, 'E'], [60, 'D'], [69, 'D'],
    [70, 'C'], [79, 'C'], [80, 'B'], [89, 'B'], [90, 'A'], [100, 'A'],
  ] as const) {
    it(`grades ${score_} as ${letter}`, () => {
      assert.equal(gradeFor(defaultScale(), score_).letter, letter);
    });
  }

  it('has an exact pass boundary', () => {
    assert.equal(passed(defaultScale(), 49), false);
    assert.equal(passed(defaultScale(), 50), true);
  });

  it('clamps scores outside the range', () => {
    assert.equal(gradeFor(defaultScale(), 255).letter, 'A');
    assert.equal(gradeFor(defaultScale(), -5).letter, 'F');
  });

  it('reports the top letter, and none for an empty scale', () => {
    assert.equal(topLetter(defaultScale()), 'A');
    assert.equal(topLetter({ bands: [], passMark: 0 }), null);
  });

  it('sorts bands highest first regardless of input order', () => {
    const scale = buildTemplate(
      [band('F', 'x', 0, 49), band('C', 'x', 50, 79), band('A', 'x', 80, 100)],
      50,
    );
    assert.deepEqual(scale.bands.map((b) => b.letter), ['A', 'C', 'F']);
  });

  it('allows a single-point band and a pass mark of zero', () => {
    const scale = buildTemplate([band('A', 'x', 100, 100), band('F', 'x', 0, 99)], 100);
    assert.equal(gradeFor(scale, 99).letter, 'F');
    assert.equal(gradeFor(scale, 100).letter, 'A');
    assert.equal(passed(buildTemplate(valid(), 0), 0), true);
  });

  it('uppercases band letters', () => {
    assert.equal(
      buildTemplate([band('a', 'x', 50, 100), band('f', 'x', 0, 49)], 50).bands[0]?.letter,
      'A',
    );
  });

  const rejections: [string, ReturnType<typeof band>[], number][] = [
    ['too few bands', [], 50],
    ['one band', [band('A', 'x', 0, 100)], 50],
    ['an inverted band', [band('A', 'x', 100, 50), band('F', 'x', 0, 49)], 50],
    ['a duplicate letter', [band('A', 'x', 50, 100), band('A', 'x', 0, 49)], 50],
    ['a gap', [band('A', 'x', 80, 100), band('F', 'x', 0, 69)], 80],
    ['an overlap', [band('A', 'x', 50, 100), band('F', 'x', 0, 60)], 50],
    ['no floor', [band('A', 'x', 50, 100), band('F', 'x', 10, 49)], 50],
    ['no ceiling', [band('A', 'x', 50, 90), band('F', 'x', 0, 49)], 50],
    ['a pass mark past 100', [band('A', 'x', 50, 100), band('F', 'x', 0, 49)], 101],
    ['a pass mark below zero', [band('A', 'x', 50, 100), band('F', 'x', 0, 49)], -1],
    ['a pass mark mid-band', [band('A', 'x', 50, 100), band('F', 'x', 0, 49)], 75],
  ];

  for (const [why, bands, passMark] of rejections) {
    it(`rejects ${why}`, () => {
      assert.throws(() => buildTemplate(bands, passMark));
    });
  }

  it('names the uncovered range in a gap', () => {
    assert.throws(
      () => buildTemplate([band('A', 'x', 80, 100), band('F', 'x', 0, 69)], 80),
      /70\.\.79/,
    );
  });

  it('flags bands no score can land in, without rejecting them', () => {
    const scale = buildTemplate(
      [band('A', 'x', 50, 100), band('D', 'x', 45, 49), band('F', 'x', 0, 44)],
      50,
    );
    assert.deepEqual(unreachableBands(scale, 10), ['D']);
    assert.deepEqual(unreachableBands(defaultScale(), 10), []);
    assert.deepEqual(unreachableBands(defaultScale(), 1), []);
  });

  for (const step of [0, -1]) {
    it(`reports nothing for a step of ${step} rather than dividing by zero`, () => {
      assert.deepEqual(unreachableBands(defaultScale(), step), []);
    });
  }

  it('has inclusive band bounds', () => {
    const good = band('C', 'Good', 70, 79);
    assert.equal(contains(good, 70), true);
    assert.equal(contains(good, 79), true);
    assert.equal(contains(good, 69), false);
    assert.equal(contains(good, 80), false);
  });
});

describe('Courses and scoring', () => {
  const courseOf = (count: number) =>
    makeCourse(
      code('TEST'),
      'Test Course',
      Array.from({ length: count }, (_, i) => trueFalse(`statement ${i}`, true)),
    );
  const answers = (right: number, total: number): Answer[] =>
    Array.from({ length: total }, (_, i) => ({ type: 'bool', value: i < right }));

  it('matches points per question to the question count', () => {
    assert.equal(POINTS_PER_QUESTION, 10);
    assert.equal(QUESTIONS_PER_COURSE * POINTS_PER_QUESTION, 100);
  });

  it('derives state from the question count', () => {
    assert.equal(state(courseOf(0)), 'draft');
    assert.equal(state(courseOf(9)), 'draft');
    assert.equal(state(courseOf(10)), 'open');
    assert.equal(isOpen(courseOf(10)), true);
  });

  it('starts with no teacher and the default scale', () => {
    const course = courseOf(10);
    assert.equal(course.teacher, null);
    assert.equal(course.grading.passMark, 50);
  });

  for (let right = 0; right <= 10; right++) {
    it(`scores ${right} correct as ${right * 10}`, () => {
      assert.equal(score(courseOf(10), answers(right, 10)), right * 10);
    });
  }

  it('counts missing answers as wrong and ignores surplus', () => {
    assert.equal(score(courseOf(10), answers(4, 4)), 40);
    assert.equal(score(courseOf(10), []), 0);
    assert.equal(score(courseOf(10), answers(50, 50)), 100);
  });

  it('scores an empty course as zero rather than dividing by zero', () => {
    assert.equal(score(courseOf(0), answers(1, 1)), 0);
  });

  it('scores a non-standard question count as a percentage', () => {
    assert.equal(score(courseOf(4), answers(3, 4)), 75);
  });
});

describe('People and the enrolment cap', () => {
  const student = () => makeStudent(studentId(1), { name: 'Ada Obi', email: 'a@b.co', phone: '1' });

  it('starts empty with room', () => {
    const s = student();
    assert.deepEqual(s.enrolments, []);
    assert.equal(hasRoom(s), true);
  });

  it('accepts up to the cap then refuses', () => {
    const s = student();
    assert.equal(addEnrolment(s, code('RUST')), true);
    assert.equal(addEnrolment(s, code('SOLIDITY')), true);
    assert.equal(hasRoom(s), false);
    assert.equal(addEnrolment(s, code('WEB3')), false);
    assert.equal(s.enrolments.length, MAX_ENROLMENTS);
  });

  it('refuses a duplicate even with room to spare', () => {
    const s = student();
    addEnrolment(s, code('RUST'));
    assert.equal(addEnrolment(s, code('RUST')), false);
    assert.equal(s.enrolments.length, 1);
  });

  it('frees a slot when dropping', () => {
    const s = student();
    addEnrolment(s, code('RUST'));
    addEnrolment(s, code('SOLIDITY'));
    assert.equal(removeEnrolment(s, code('RUST')), true);
    assert.equal(addEnrolment(s, code('WEB3')), true);
    assert.deepEqual(s.enrolments, [code('SOLIDITY'), code('WEB3')]);
  });

  it('reports no change when dropping something not held', () => {
    assert.equal(removeEnrolment(student(), code('RUST')), false);
  });

  it('matches only the held courses', () => {
    const s = student();
    addEnrolment(s, code('RUST'));
    assert.equal(isEnrolledIn(s, code('RUST')), true);
    assert.equal(isEnrolledIn(s, code('WEB3')), false);
  });
});

describe('Attempt history', () => {
  const answers: Answer[] = [{ type: 'bool', value: true }];

  it('reports nothing when empty', () => {
    const log = new AttemptLog();
    assert.equal(log.isEmpty, true);
    assert.equal(log.count, 0);
    assert.equal(log.latest, null);
    assert.equal(log.previous, null);
    assert.equal(log.liveScore, null);
    assert.equal(log.bestScore, null);
    assert.deepEqual(log.all, []);
  });

  it('numbers attempts from one', () => {
    const log = new AttemptLog();
    assert.equal(log.push(answers, 60).number, 1);
    assert.equal(log.push(answers, 80).number, 2);
    assert.equal(log.count, 2);
  });

  it('treats the latest attempt as live, even when worse', () => {
    const log = new AttemptLog();
    log.push(answers, 90);
    log.push(answers, 40);
    assert.equal(log.liveScore, 40);
    assert.equal(log.bestScore, 90);
  });

  it('reports nothing before a single attempt', () => {
    const log = new AttemptLog();
    log.push(answers, 60);
    assert.equal(log.previous, null, 'nothing precedes the first attempt');
  });

  it('reports the attempt before the live one', () => {
    const log = new AttemptLog();
    log.push(answers, 60);
    log.push(answers, 80);
    assert.equal(log.previous?.score, 60);
  });

  it('keeps history in order', () => {
    const log = new AttemptLog();
    for (const s of [30, 60, 90]) log.push(answers, s);
    assert.deepEqual(log.all.map((a) => a.score), [30, 60, 90]);
  });
});

describe('Field-shape rules', () => {
  const cases: [string, (v: string) => string | null, string[], string[]][] = [
    ['personName', validate.personName, ['Ada Obi', "O'Neill-Smith", 'Ng', 'a'.repeat(50)],
      ['A', 'a'.repeat(51), 'Ada2', 'Ada@Obi', '']],
    ['schoolName', validate.schoolName, ['Web3 Academy', 'abc', 'a'.repeat(80)],
      ['ab', 'a'.repeat(81)]],
    ['address', validate.address, ['12 Admiralty Way, Lekki', 'abcde', 'a'.repeat(120)],
      ['abcd', 'a'.repeat(121)]],
    ['email', validate.email, ['ada@web3academy.ng', 'a.b@sub.domain.co.uk'],
      ['ada', '@example.com', 'ada@', 'ada@example', 'ada@@example.com', 'ada@.com', 'ada@example.c']],
    ['phone', validate.phone, ['08031234567', '+234 803 123 4567', '(080) 312-3456', '1234567'],
      ['123456', '1234567890123456', '0803abc4567', '+++', '', '   ']],
    ['questionText', validate.questionText, ['What is a borrow?'], ['hi', 'a'.repeat(201)]],
    ['answerText', validate.answerText, ['mut'], ['', 'a'.repeat(101)]],
    ['courseTitle', validate.courseTitle, ['Rust Programming'], ['ab', 'a'.repeat(61)]],
    ['gradeLabel', validate.gradeLabel, ['Distinction'], ['', 'a'.repeat(31)]],
  ];

  for (const [name, rule, good, bad] of cases) {
    it(`${name} accepts what it should`, () => {
      for (const value of good) assert.equal(rule(value), null, JSON.stringify(value));
    });
    it(`${name} rejects what it should`, () => {
      for (const value of bad) assert.notEqual(rule(value), null, JSON.stringify(value));
    });
  }
});
