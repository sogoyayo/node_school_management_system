import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { band, topLetter } from '../src/domain/grade.js';
import { managerId, studentId, teacherId } from '../src/domain/ids.js';
import { trueFalse } from '../src/domain/question.js';
import { BelowPassMark, CourseNotOpen, EnrollmentLimit, NotYourCourse } from '../src/errors.js';
import * as render from '../src/cli/render.js';
import { code, contact, newSchool, services, sit, studentIn, teacherFor } from './fixtures.js';

describe('The whole flow, front door', () => {
  it('takes a school from creation to a graduate', () => {
    const svc = services();

    // A manager creates the school and gets its code.
    const made = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });
    assert.equal(made.manager, managerId(1));
    assert.equal(made.seededCourses, 5);

    // Staff and students join with that code.
    assert.equal(svc.registration.verifySchoolCode(made.code), made.code);
    const teacher = svc.registration.addTeacher(made.code, contact('Bola Ade'));
    const student = svc.registration.addStudent(made.code, contact('Dami Ola'));
    assert.equal(teacher, teacherId(1));
    assert.equal(student, studentId(1));

    // The manager wires the teacher to a course.
    svc.assignment.assign(made.code, teacher, code('RUST'));

    // The student enrols and sits the quiz, failing first.
    svc.enrollment.enroll(made.code, student, code('RUST'));
    const failed = sit(svc, made.code, student, 'RUST', 4);
    assert.equal(failed.passed, false);

    // The teacher cannot clear them yet, and is told why.
    assert.throws(
      () => svc.marking.markGraduated(made.code, teacher, student, code('RUST')),
      BelowPassMark,
    );

    // They retake, and the latest attempt stands.
    const retake = sit(svc, made.code, student, 'RUST', 9);
    assert.equal(retake.attemptNumber, 2);
    assert.equal(retake.previousScore, 40);
    assert.equal(retake.passed, true);

    // Now the clearance goes through, and the report agrees.
    assert.equal(svc.marking.markGraduated(made.code, teacher, student, code('RUST')), 90);
    const report = svc.reporting.studentReport(made.code, student);
    assert.equal(report.graduated, true);
    assert.deepEqual(report.outstanding, []);
    assert.match(render.studentReport(report), /GRADUATED from this school/);
  });

  it('runs two schools side by side without them touching', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');

    const teacherA = teacherFor(svc, a, 'RUST', 'Bola Ade');
    const teacherB = teacherFor(svc, b, 'RUST', 'Femi Ojo');
    const studentA = studentIn(svc, a, 'Dami Ola', ['RUST']);
    const studentB = studentIn(svc, b, 'Gbenga Alao', ['RUST']);

    sit(svc, a, studentA, 'RUST', 9);
    sit(svc, b, studentB, 'RUST', 3);
    svc.marking.markGraduated(a, teacherA, studentA, code('RUST'));

    assert.equal(svc.reporting.studentReport(a, studentA).graduated, true);
    assert.equal(svc.reporting.studentReport(b, studentB).graduated, false);

    // B's teacher rescales B's RUST; A's is untouched.
    svc.grading.updateTemplate(
      b,
      teacherB,
      code('RUST'),
      [band('P', 'Pass', 30, 100), band('F', 'Fail', 0, 29)],
      30,
    );
    assert.equal(svc.grading.template(b, code('RUST')).passMark, 30);
    assert.equal(svc.grading.template(a, code('RUST')).passMark, 50);
    assert.equal(svc.reporting.courseResult(b, studentB, code('RUST')).passed, true);
  });

  it('walks a manager-authored course from draft to graduation', () => {
    const svc = services();
    const at = newSchool(svc);
    const student = studentIn(svc, at, 'Dami Ola', []);

    // Three questions in, it is a draft and nobody can enrol.
    const partial = Array.from({ length: 3 }, (_, i) => trueFalse(`statement ${i}`, true));
    assert.equal(svc.school.createCourse(at, code('COBOL'), 'COBOL Basics', partial), 'draft');
    assert.throws(() => svc.enrollment.enroll(at, student, code('COBOL')), CourseNotOpen);

    // Authored in full, it opens.
    const full = Array.from({ length: 10 }, (_, i) => trueFalse(`statement ${i}`, i % 2 === 0));
    assert.equal(svc.school.createCourse(at, code('GO'), 'Go Basics', full), 'open');

    const teacher = teacherFor(svc, at, 'GO', 'Bola Ade');
    svc.enrollment.enroll(at, student, code('GO'));

    const answers = full.map((q, i) => {
      const right = q.kind.type === 'trueFalse' && q.kind.correct;
      return { type: 'bool' as const, value: i < 7 ? right : !right };
    });
    const outcome = svc.quiz.submit(at, student, code('GO'), answers);
    assert.equal(outcome.score, 70);
    assert.equal(svc.marking.markGraduated(at, teacher, student, code('GO')), 70);
  });

  it('holds every rule when they are hit in sequence', () => {
    const svc = services();
    const at = newSchool(svc);
    const rust = teacherFor(svc, at, 'RUST', 'Bola Ade');
    const web3 = teacherFor(svc, at, 'WEB3', 'Chidi Eze');
    const student = studentIn(svc, at, 'Dami Ola', ['RUST', 'SOLIDITY']);

    // Third enrolment refused; dropping one frees the slot.
    assert.throws(() => svc.enrollment.enroll(at, student, code('WEB3')), EnrollmentLimit);
    svc.enrollment.drop(at, student, code('SOLIDITY'));
    svc.enrollment.enroll(at, student, code('WEB3'));

    // A teacher may not touch a course that is not theirs.
    assert.throws(
      () => svc.marking.markGraduated(at, web3, student, code('RUST')),
      NotYourCourse,
    );
    assert.throws(
      () =>
        svc.grading.updateTemplate(
          at,
          web3,
          code('RUST'),
          [band('P', 'Pass', 50, 100), band('F', 'Fail', 0, 49)],
          50,
        ),
      NotYourCourse,
    );

    // Both courses passed and cleared: the student graduates the school.
    sit(svc, at, student, 'RUST', 7);
    sit(svc, at, student, 'WEB3', 6);
    svc.marking.markGraduated(at, rust, student, code('RUST'));
    svc.marking.markGraduated(at, web3, student, code('WEB3'));
    assert.equal(svc.reporting.studentReport(at, student).graduated, true);

    // Raising RUST's bar strands them again, and says so.
    const outcome = svc.grading.updateTemplate(
      at,
      rust,
      code('RUST'),
      [band('P', 'Pass', 80, 100), band('F', 'Fail', 0, 79)],
      80,
    );
    assert.deepEqual(outcome.revoked, [student]);
    assert.equal(svc.reporting.studentReport(at, student).graduated, false);

    // They retake to the new bar and are cleared again.
    sit(svc, at, student, 'RUST', 9);
    svc.marking.markGraduated(at, rust, student, code('RUST'));
    assert.equal(svc.reporting.studentReport(at, student).graduated, true);
  });

  it('gives a top scorer the top-tier advice on the course’s own scale', () => {
    const svc = services();
    const at = newSchool(svc);
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const outcome = sit(svc, at, student, 'RUST', 10);

    const advice = render.retakeAdvice(outcome, topLetter(svc.grading.template(at, code('RUST'))));
    assert.match(advice, /Outstanding/);
    assert.match(advice, /nothing left to gain/);
  });

  it('keeps the school roll and the course roster agreeing', () => {
    const svc = services();
    const at = newSchool(svc);
    const teacher = teacherFor(svc, at, 'RUST', 'Bola Ade');
    const first = studentIn(svc, at, 'Dami Ola', ['RUST']);
    const second = studentIn(svc, at, 'Bisi Eze', ['RUST', 'WEB3']);

    sit(svc, at, first, 'RUST', 8);
    sit(svc, at, second, 'RUST', 2);
    svc.marking.markGraduated(at, teacher, first, code('RUST'));

    const roll = svc.reporting.schoolRoll(at);
    const roster = svc.reporting.courseResults(at, code('RUST'));

    assert.deepEqual(roll.map((r) => r.student), [first, second]);
    assert.deepEqual(roster.map((r) => r.student), [first, second]);
    for (const row of roster) {
      const fromRoll = roll
        .find((r) => r.student === row.student)
        ?.results.find((r) => r.course === code('RUST'));
      assert.deepEqual(row.result, fromRoll, 'the roster and the roll must not disagree');
    }
  });
});
