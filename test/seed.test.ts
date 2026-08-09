import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QUESTIONS_PER_COURSE, isOpen, score } from '../src/domain/course.js';
import { expectedAnswer, isCorrect, normalise, type Answer } from '../src/domain/question.js';
import { courseTitle, questionText } from '../src/domain/validation.js';
import { catalogue } from '../src/seed.js';

describe('The seeded catalogue', () => {
  const courses = catalogue();

  it('ships the five advertised courses', () => {
    assert.deepEqual(
      courses.map((c) => c.code),
      ['RUST', 'SOLIDITY', 'WEB3', 'PROMPT', 'WEB2'],
    );
  });

  it('opens every course with a full question set', () => {
    for (const course of courses) {
      assert.equal(course.questions.length, QUESTIONS_PER_COURSE, course.code);
      assert.equal(isOpen(course), true, course.code);
    }
  });

  it('starts every course unassigned and on the default scale', () => {
    for (const course of courses) {
      assert.equal(course.teacher, null, course.code);
      assert.equal(course.grading.passMark, 50, course.code);
    }
  });

  it('gives every course a title the validator would accept', () => {
    for (const course of courses) {
      assert.equal(courseTitle(course.title), null, course.code);
    }
  });

  it('writes every question the way the validator demands', () => {
    for (const course of courses) {
      for (const question of course.questions) {
        assert.equal(questionText(question.prompt), null, question.prompt);
      }
    }
  });

  it('has a reachable answer for every question', () => {
    for (const course of courses) {
      for (const question of course.questions) {
        assert.notEqual(expectedAnswer(question), '(none)', question.prompt);
      }
    }
  });

  it('keeps every multiple-choice question honest', () => {
    for (const course of courses) {
      for (const { kind, prompt } of course.questions) {
        if (kind.type !== 'multipleChoice') continue;
        assert.ok(kind.options.length >= 2, prompt);
        assert.ok(kind.correct < kind.options.length, prompt);
        assert.equal(
          new Set(kind.options).size,
          kind.options.length,
          `${prompt} repeats an option`,
        );
      }
    }
  });

  it('gives every gap question at least one accepted spelling', () => {
    for (const course of courses) {
      for (const { kind, prompt } of course.questions) {
        if (kind.type !== 'fillInGap') continue;
        assert.ok(kind.accepted.length >= 1, prompt);
        for (const accepted of kind.accepted) {
          assert.notEqual(normalise(accepted), '', `${prompt} accepts an empty answer`);
          assert.equal(isCorrect({ prompt, kind }, { type: 'text', value: accepted }), true);
        }
      }
    }
  });

  it('mixes all three question kinds in every course', () => {
    for (const course of courses) {
      const kinds = new Set(course.questions.map((q) => q.kind.type));
      assert.deepEqual([...kinds].sort(), ['fillInGap', 'multipleChoice', 'trueFalse'], course.code);
    }
  });

  it('scores a fully correct paper at 100 in every course', () => {
    for (const course of courses) {
      const answers: Answer[] = course.questions.map(({ kind }) => {
        switch (kind.type) {
          case 'multipleChoice':
            return { type: 'choice', index: kind.correct };
          case 'trueFalse':
            return { type: 'bool', value: kind.correct };
          default:
            return { type: 'text', value: kind.accepted[0] as string };
        }
      });
      assert.equal(score(course, answers), 100, course.code);
    }
  });

  it('does not answer true to everything', () => {
    const trueFalse = courses
      .flatMap((c) => c.questions)
      .filter((q) => q.kind.type === 'trueFalse');
    const yes = trueFalse.filter((q) => q.kind.type === 'trueFalse' && q.kind.correct).length;
    assert.ok(yes > 0 && yes < trueFalse.length, 'a guesser should not sweep the true/false');
  });

  it('hands every school its own copy', () => {
    const first = catalogue();
    const second = catalogue();
    const target = first[0];
    assert.ok(target);
    target.grading = { bands: [], passMark: 99 };
    assert.equal(second[0]?.grading.passMark, 50, 'one school must not rescale another');
  });
});
