import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { band } from '../src/domain/grade.js';
import { CourseNotFound } from '../src/errors.js';
import { code, newSchool, services, sit, studentIn, teacherFor } from './fixtures.js';

const school = () => {
  const svc = services();
  const at = newSchool(svc);
  const teacher = teacherFor(svc, at, 'RUST', 'Bola Ade');
  return { svc, at, teacher };
};

describe('A single course result', () => {
  it('reports an untouched course as blank rather than zero', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const result = svc.reporting.courseResult(at, student, code('RUST'));

    assert.equal(result.course, code('RUST'));
    assert.equal(result.title, 'Rust Programming');
    assert.equal(result.attempts, 0);
    assert.equal(result.score, null, 'no attempt is not the same as a score of 0');
    assert.equal(result.best, null);
    assert.equal(result.letter, null);
    assert.equal(result.label, null);
    assert.equal(result.passMark, 50);
    assert.equal(result.passed, false);
    assert.equal(result.graduated, false);
  });

  it('names the assigned teacher, and reports none when the course is free', () => {
    const { svc, at, teacher } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST', 'WEB3']);

    assert.equal(svc.reporting.courseResult(at, student, code('RUST')).teacher, teacher);
    assert.equal(svc.reporting.courseResult(at, student, code('WEB3')).teacher, null);
  });

  it('reports the live score and the best separately', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 9);
    sit(svc, at, student, 'RUST', 4);

    const result = svc.reporting.courseResult(at, student, code('RUST'));
    assert.equal(result.attempts, 2);
    assert.equal(result.score, 40, 'the latest sitting stands');
    assert.equal(result.best, 90);
    assert.equal(result.letter, 'F');
    assert.equal(result.passed, false);
  });

  it('grades through the course’s current scale', () => {
    const { svc, at, teacher } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 7);
    assert.equal(svc.reporting.courseResult(at, student, code('RUST')).letter, 'C');

    svc.grading.updateTemplate(
      at,
      teacher,
      code('RUST'),
      [band('P', 'Pass', 80, 100), band('F', 'Fail', 0, 79)],
      80,
    );

    const after = svc.reporting.courseResult(at, student, code('RUST'));
    assert.equal(after.letter, 'F');
    assert.equal(after.label, 'Fail');
    assert.equal(after.passMark, 80);
    assert.equal(after.passed, false, 'a pass can be revoked by a rescale');
  });

  it('names a course the school does not have', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    assert.throws(() => svc.reporting.courseResult(at, student, code('COBOL')), CourseNotFound);
  });
});
