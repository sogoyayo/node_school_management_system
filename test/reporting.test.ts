import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { band } from '../src/domain/grade.js';
import { studentId } from '../src/domain/ids.js';
import { CourseNotFound, WrongSchool } from '../src/errors.js';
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

describe('A student report', () => {
  it('lists a row per enrolment, in enrolment order', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['WEB3', 'RUST']);
    const report = svc.reporting.studentReport(at, student);

    assert.equal(report.student, student);
    assert.equal(report.name, 'Dami Ola');
    assert.deepEqual(report.results.map((r) => r.course), [code('WEB3'), code('RUST')]);
  });

  it('says a student with no courses has not graduated, and why', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', []);
    const report = svc.reporting.studentReport(at, student);

    assert.equal(report.graduated, false);
    assert.deepEqual(report.outstanding, ['not enrolled in any course']);
  });

  it('names an unsat quiz as outstanding', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    assert.deepEqual(svc.reporting.studentReport(at, student).outstanding, [
      'RUST — quiz not sat yet',
    ]);
  });

  it('names a failing score with both numbers', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 3);
    assert.deepEqual(svc.reporting.studentReport(at, student).outstanding, [
      'RUST — scored 30, below the pass mark of 50',
    ]);
  });

  it('distinguishes a pass awaiting clearance from a failure', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 7);
    assert.deepEqual(svc.reporting.studentReport(at, student).outstanding, [
      "RUST — passed with 70, awaiting the teacher's clearance",
    ]);
    assert.equal(svc.reporting.studentReport(at, student).graduated, false);
  });

  it('withholds school graduation while one enrolled course is uncleared', () => {
    const { svc, at, teacher } = school();
    teacherFor(svc, at, 'WEB3', 'Chidi Eze');
    const student = studentIn(svc, at, 'Dami Ola', ['RUST', 'WEB3']);
    sit(svc, at, student, 'RUST', 8);
    sit(svc, at, student, 'WEB3', 8);
    svc.marking.markGraduated(at, teacher, student, code('RUST'));

    const report = svc.reporting.studentReport(at, student);
    assert.equal(report.graduated, false);
    assert.deepEqual(report.outstanding, [
      "WEB3 — passed with 80, awaiting the teacher's clearance",
    ]);
  });

  it('graduates a student once every enrolled course is cleared', () => {
    const { svc, at, teacher } = school();
    const web3 = teacherFor(svc, at, 'WEB3', 'Chidi Eze');
    const student = studentIn(svc, at, 'Dami Ola', ['RUST', 'WEB3']);
    sit(svc, at, student, 'RUST', 8);
    sit(svc, at, student, 'WEB3', 6);
    svc.marking.markGraduated(at, teacher, student, code('RUST'));
    svc.marking.markGraduated(at, web3, student, code('WEB3'));

    const report = svc.reporting.studentReport(at, student);
    assert.equal(report.graduated, true);
    assert.deepEqual(report.outstanding, []);
    assert.equal(report.results.every((r) => r.graduated), true);
  });

  it('un-graduates a student whose retake drops below the bar', () => {
    const { svc, at, teacher } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 8);
    svc.marking.markGraduated(at, teacher, student, code('RUST'));
    assert.equal(svc.reporting.studentReport(at, student).graduated, true);

    sit(svc, at, student, 'RUST', 1);
    assert.equal(svc.reporting.studentReport(at, student).graduated, false);
  });

  it('refuses a student from another school', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const other = newSchool(svc, 'Lagos Tech');
    assert.throws(() => svc.reporting.studentReport(other, student), WrongSchool);
  });
});

describe('The school roll', () => {
  it('is empty until somebody registers', () => {
    const { svc, at } = school();
    assert.deepEqual(svc.reporting.schoolRoll(at), []);
  });

  it('lists every student in ID order', () => {
    const { svc, at } = school();
    const first = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const second = studentIn(svc, at, 'Bisi Eze', ['RUST']);

    const roll = svc.reporting.schoolRoll(at);
    assert.deepEqual(roll.map((r) => r.student), [first, second]);
    assert.deepEqual(roll.map((r) => r.name), ['Dami Ola', 'Bisi Eze']);
  });

  it('reports each student’s own standing', () => {
    const { svc, at, teacher } = school();
    const graduate = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const other = studentIn(svc, at, 'Bisi Eze', ['RUST']);
    sit(svc, at, graduate, 'RUST', 9);
    sit(svc, at, other, 'RUST', 2);
    svc.marking.markGraduated(at, teacher, graduate, code('RUST'));

    const roll = svc.reporting.schoolRoll(at);
    assert.deepEqual(roll.map((r) => r.graduated), [true, false]);
  });

  it('counts only its own school’s students', () => {
    const { svc, at } = school();
    studentIn(svc, at, 'Dami Ola', ['RUST']);
    const other = newSchool(svc, 'Lagos Tech');
    studentIn(svc, other, 'Femi Ojo', ['RUST']);

    assert.equal(svc.reporting.schoolRoll(at).length, 1);
    assert.equal(svc.reporting.schoolRoll(other).length, 1);
  });
});

describe('A course roster', () => {
  it('is empty for a course nobody holds', () => {
    const { svc, at } = school();
    studentIn(svc, at, 'Dami Ola', ['RUST']);
    assert.deepEqual(svc.reporting.courseResults(at, code('PROMPT')), []);
  });

  it('lists only the students holding that course, in ID order', () => {
    const { svc, at } = school();
    const first = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const second = studentIn(svc, at, 'Bisi Eze', ['RUST']);
    studentIn(svc, at, 'Chidi Eze', ['WEB3']);

    const rows = svc.reporting.courseResults(at, code('RUST'));
    assert.deepEqual(rows.map((r) => r.student), [first, second]);
    assert.deepEqual(rows.map((r) => r.name), ['Dami Ola', 'Bisi Eze']);
  });

  it('carries each student’s result for that course', () => {
    const { svc, at } = school();
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    sit(svc, at, student, 'RUST', 6);

    const [row] = svc.reporting.courseResults(at, code('RUST'));
    assert.equal(row?.result.score, 60);
    assert.equal(row?.result.letter, 'D');
    assert.equal(row?.result.course, code('RUST'));
  });

  it('names a course the school does not have', () => {
    const { svc, at } = school();
    assert.throws(() => svc.reporting.courseResults(at, code('COBOL')), CourseNotFound);
  });

  it('reports nothing for a student who never registered', () => {
    const { svc, at } = school();
    const result = svc.reporting.courseResult(at, studentId(99), code('RUST'));
    assert.equal(result.score, null);
    assert.equal(result.graduated, false);
  });
});
