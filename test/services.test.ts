import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { QUESTIONS_PER_COURSE } from '../src/domain/course.js';
import { band, defaultScale, gradeFor } from '../src/domain/grade.js';
import { managerId, schoolCode, studentId, teacherId } from '../src/domain/ids.js';
import { MAX_ENROLMENTS } from '../src/domain/people.js';
import { trueFalse, type Question } from '../src/domain/question.js';
import {
  AlreadyEnrolled,
  AlreadyGraduated,
  BelowPassMark,
  CourseAlreadyAssigned,
  CourseNotAssigned,
  CourseNotFound,
  CourseNotOpen,
  DuplicateCourse,
  EnrollmentLimit,
  InvalidTemplate,
  NoAttempt,
  NotEnrolled,
  NotGraduated,
  NotYourCourse,
  SchoolNotFound,
  StudentNotFound,
  TeacherNotFound,
  ValidationError,
  WrongSchool,
  WrongSchoolCode,
} from '../src/errors.js';
import { code, contact, newSchool, services, sit, studentIn, teacherFor } from './fixtures.js';

const paper = (n = QUESTIONS_PER_COURSE): Question[] =>
  Array.from({ length: n }, (_, i) => trueFalse(`statement ${i}`, true));

describe('Creating a school', () => {
  it('returns a code, a manager and the seeded course count', () => {
    const svc = services();
    const made = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });

    assert.match(made.code, /^WEB3-\d{4}$/);
    assert.equal(made.manager, managerId(1));
    assert.equal(made.seededCourses, 5);
    assert.equal(svc.store.school(made.code).courseCount, 5);
  });

  it('installs the owner as the school’s one manager', () => {
    const svc = services();
    const made = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });

    const school = svc.store.school(made.code);
    assert.equal(school.manager.id, made.manager);
    assert.equal(school.manager.contact.name, 'Ada Obi');
    assert.equal(svc.store.schoolOfManager(made.manager), made.code);
  });

  it('trims the name and address it stores', () => {
    const svc = services();
    const made = svc.school.create({
      name: '  Web3 Academy  ',
      address: '  12 Admiralty Way, Lekki  ',
      owner: contact('Ada Obi'),
    });
    assert.equal(svc.store.school(made.code).name, 'Web3 Academy');
    assert.equal(svc.store.school(made.code).address, '12 Admiralty Way, Lekki');
  });

  const badRequests: [string, { name: string; address: string; owner: ReturnType<typeof contact> }][] = [
    ['a two-letter name', { name: 'Ac', address: '12 Admiralty Way', owner: contact('Ada Obi') }],
    ['a four-letter address', { name: 'Web3 Academy', address: 'Lekk', owner: contact('Ada Obi') }],
    ['a one-letter owner', { name: 'Web3 Academy', address: '12 Admiralty Way', owner: contact('A') }],
    [
      'a malformed owner email',
      {
        name: 'Web3 Academy',
        address: '12 Admiralty Way',
        owner: { name: 'Ada Obi', email: 'ada', phone: '08031234567' },
      },
    ],
    [
      'a too-short owner phone',
      {
        name: 'Web3 Academy',
        address: '12 Admiralty Way',
        owner: { name: 'Ada Obi', email: 'ada@web3.ng', phone: '123' },
      },
    ],
  ];

  for (const [why, request] of badRequests) {
    it(`refuses ${why}`, () => {
      const svc = services();
      assert.throws(() => svc.school.create(request), ValidationError);
      assert.equal(svc.store.isEmpty, true, 'nothing is stored when creation is refused');
    });
  }

  it('keeps two schools entirely independent', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');

    assert.notEqual(a, b);
    assert.equal(svc.store.count, 2);

    teacherFor(svc, a, 'RUST', 'Bola Ade');
    assert.equal(svc.store.school(a).course(code('RUST')).teacher, teacherId(1));
    assert.equal(
      svc.store.school(b).course(code('RUST')).teacher,
      null,
      'RUST at one school is a different course from RUST at another',
    );
  });
});

describe('Authoring a course', () => {
  it('lands as a draft until it has a full question set', () => {
    const svc = services();
    const school = newSchool(svc);

    assert.equal(svc.school.createCourse(school, code('COBOL'), 'COBOL Basics', paper(3)), 'draft');
    assert.equal(svc.school.createCourse(school, code('GO'), 'Go Basics', paper()), 'open');
    assert.equal(svc.store.school(school).courseCount, 7);
  });

  it('refuses a code the school already uses', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.throws(
      () => svc.school.createCourse(school, code('RUST'), 'Rust Again', paper()),
      DuplicateCourse,
    );
  });

  it('refuses a title too short to mean anything', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.throws(
      () => svc.school.createCourse(school, code('COBOL'), 'Co', paper()),
      ValidationError,
    );
    assert.equal(svc.store.school(school).hasCourse(code('COBOL')), false);
  });

  it('refuses to author into a school that does not exist', () => {
    const svc = services();
    assert.throws(
      () => svc.school.createCourse(schoolCode(1), code('COBOL'), 'COBOL Basics', paper()),
      SchoolNotFound,
    );
  });
});

describe('Registration', () => {
  it('accepts a real school code and refuses anything else', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.equal(svc.registration.verifySchoolCode(school), school);
    assert.throws(() => svc.registration.verifySchoolCode(schoolCode(1)), WrongSchoolCode);
  });

  it('numbers teachers and students from separate sequences', () => {
    const svc = services();
    const school = newSchool(svc);

    assert.equal(svc.registration.addTeacher(school, contact('Bola Ade')), teacherId(1));
    assert.equal(svc.registration.addStudent(school, contact('Dami Ola')), studentId(1));
    assert.equal(svc.registration.addTeacher(school, contact('Chidi Eze')), teacherId(2));
    assert.equal(svc.store.school(school).teacherCount, 2);
    assert.equal(svc.store.school(school).studentCount, 1);
  });

  it('numbers people globally, so a login resolves its school in one lookup', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');

    const first = svc.registration.addTeacher(a, contact('Bola Ade'));
    const second = svc.registration.addTeacher(b, contact('Chidi Eze'));

    assert.equal(first, teacherId(1));
    assert.equal(second, teacherId(2), 'IDs do not restart per school');
    assert.equal(svc.store.schoolOfTeacher(first), a);
    assert.equal(svc.store.schoolOfTeacher(second), b);
  });

  it('validates contact details before allocating an ID', () => {
    const svc = services();
    const school = newSchool(svc);

    assert.throws(
      () => svc.registration.addTeacher(school, { name: 'B', email: 'b@c.ng', phone: '08031234567' }),
      ValidationError,
    );
    assert.equal(
      svc.registration.addTeacher(school, contact('Bola Ade')),
      teacherId(1),
      'a refused registration must not burn an ID',
    );
  });

  it('refuses to register into a school that does not exist', () => {
    const svc = services();
    assert.throws(
      () => svc.registration.addTeacher(schoolCode(1), contact('Bola Ade')),
      SchoolNotFound,
    );
    assert.throws(
      () => svc.registration.addStudent(schoolCode(1), contact('Dami Ola')),
      SchoolNotFound,
    );
  });
});

describe('Assigning a teacher to a course', () => {
  it('records the link both ways', () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');

    assert.equal(svc.store.school(school).course(code('RUST')).teacher, teacher);
    assert.equal(svc.store.school(school).teaches(teacher, code('RUST')), true);
  });

  it('lets one teacher hold several courses', () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    svc.assignment.assign(school, teacher, code('WEB3'));

    assert.deepEqual(
      svc.store.school(school).coursesOf(teacher).map((c) => c.code),
      ['RUST', 'WEB3'],
    );
  });

  it('refuses a second teacher on a taken course, naming the incumbent', () => {
    const svc = services();
    const school = newSchool(svc);
    const first = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const second = svc.registration.addTeacher(school, contact('Chidi Eze'));

    assert.throws(() => svc.assignment.assign(school, second, code('RUST')), CourseAlreadyAssigned);
    assert.throws(() => svc.assignment.assign(school, second, code('RUST')), new RegExp(first));
    assert.equal(svc.store.school(school).course(code('RUST')).teacher, first);
  });

  it('refuses even the same teacher twice — handover is deliberate', () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    assert.throws(() => svc.assignment.assign(school, teacher, code('RUST')), CourseAlreadyAssigned);
  });

  it('hands a course over in two steps', () => {
    const svc = services();
    const school = newSchool(svc);
    const first = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const second = svc.registration.addTeacher(school, contact('Chidi Eze'));

    assert.equal(svc.assignment.unassign(school, code('RUST')), first);
    svc.assignment.assign(school, second, code('RUST'));

    assert.equal(svc.store.school(school).course(code('RUST')).teacher, second);
    assert.equal(svc.store.school(school).teaches(first, code('RUST')), false);
  });

  it('refuses to unassign a course nobody holds', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.throws(() => svc.assignment.unassign(school, code('RUST')), CourseNotAssigned);
  });

  it('names an unknown teacher or course', () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = svc.registration.addTeacher(school, contact('Bola Ade'));

    assert.throws(() => svc.assignment.assign(school, teacherId(99), code('RUST')), TeacherNotFound);
    assert.throws(() => svc.assignment.assign(school, teacher, code('COBOL')), CourseNotFound);
    assert.throws(() => svc.assignment.unassign(school, code('COBOL')), CourseNotFound);
  });

  it('refuses a teacher from another school', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');
    const theirs = svc.registration.addTeacher(a, contact('Bola Ade'));

    assert.throws(() => svc.assignment.assign(b, theirs, code('RUST')), WrongSchool);
  });
});

describe('Enrolment', () => {
  it('records a course against the student', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);

    assert.deepEqual(svc.store.school(school).student(student).enrolments, [code('RUST')]);
    assert.deepEqual(
      svc.store.school(school).roster(code('RUST')).map((s) => s.id),
      [student],
    );
  });

  it('allows two courses and refuses a third', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', ['RUST', 'SOLIDITY']);

    assert.throws(() => svc.enrollment.enroll(school, student, code('WEB3')), EnrollmentLimit);
    assert.throws(
      () => svc.enrollment.enroll(school, student, code('WEB3')),
      new RegExp(String(MAX_ENROLMENTS)),
    );
    assert.equal(svc.store.school(school).student(student).enrolments.length, 2);
  });

  it('refuses a course the student already holds', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);
    assert.throws(() => svc.enrollment.enroll(school, student, code('RUST')), AlreadyEnrolled);
  });

  it('refuses a draft course, naming how many questions it still needs', () => {
    const svc = services();
    const school = newSchool(svc);
    svc.school.createCourse(school, code('COBOL'), 'COBOL Basics', paper(3));
    const student = studentIn(svc, school, 'Dami Ola', []);

    assert.throws(() => svc.enrollment.enroll(school, student, code('COBOL')), CourseNotOpen);
    assert.throws(() => svc.enrollment.enroll(school, student, code('COBOL')), /3 of 10/);
  });

  it('frees a slot when a course is dropped', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', ['RUST', 'SOLIDITY']);

    svc.enrollment.drop(school, student, code('RUST'));
    svc.enrollment.enroll(school, student, code('WEB3'));
    assert.deepEqual(svc.store.school(school).student(student).enrolments, [
      code('SOLIDITY'),
      code('WEB3'),
    ]);
  });

  it('erases the score and graduation of a dropped course', () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);

    sit(svc, school, student, 'RUST', 8);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));
    svc.enrollment.drop(school, student, code('RUST'));

    assert.equal(svc.store.school(school).liveScore(student, code('RUST')), null);
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), false);

    // Re-enrolling must not inherit a grade nobody re-earned.
    svc.enrollment.enroll(school, student, code('RUST'));
    assert.equal(svc.reporting.courseResult(school, student, code('RUST')).score, null);
  });

  it('refuses to drop a course the student does not hold', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', []);
    assert.throws(() => svc.enrollment.drop(school, student, code('RUST')), NotEnrolled);
  });

  it('names an unknown student or course', () => {
    const svc = services();
    const school = newSchool(svc);
    const student = studentIn(svc, school, 'Dami Ola', []);

    assert.throws(() => svc.enrollment.enroll(school, studentId(99), code('RUST')), StudentNotFound);
    assert.throws(() => svc.enrollment.enroll(school, student, code('COBOL')), CourseNotFound);
  });

  it('refuses a student from another school', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');
    const theirs = studentIn(svc, a, 'Dami Ola', []);

    assert.throws(() => svc.enrollment.enroll(b, theirs, code('RUST')), WrongSchool);
    assert.throws(() => svc.enrollment.drop(b, theirs, code('RUST')), WrongSchool);
  });
});

describe('Sitting a quiz', () => {
  const enrolled = () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);
    return { svc, school, teacher, student };
  };

  it('hands out the course’s questions', () => {
    const { svc, school, student } = enrolled();
    assert.equal(svc.quiz.paper(school, student, code('RUST')).length, QUESTIONS_PER_COURSE);
  });

  it('counts attempts from one', () => {
    const { svc, school, student } = enrolled();
    assert.equal(svc.quiz.nextAttemptNumber(school, student, code('RUST')), 1);
    sit(svc, school, student, 'RUST', 5);
    assert.equal(svc.quiz.nextAttemptNumber(school, student, code('RUST')), 2);
  });

  it('answers "attempt 1" for a school that does not exist rather than throwing', () => {
    const svc = services();
    assert.equal(svc.quiz.nextAttemptNumber(schoolCode(1), studentId(1), code('RUST')), 1);
  });

  it('scores, grades and reports the pass mark', () => {
    const { svc, school, student } = enrolled();
    const outcome = sit(svc, school, student, 'RUST', 8);

    assert.equal(outcome.attemptNumber, 1);
    assert.equal(outcome.score, 80);
    assert.equal(outcome.letter, 'B');
    assert.equal(outcome.label, gradeFor(defaultScale(), 80).label);
    assert.equal(outcome.passMark, 50);
    assert.equal(outcome.passed, true);
    assert.equal(outcome.previousScore, null);
    assert.equal(outcome.bestScore, 80);
    assert.equal(outcome.graduationRevoked, false);
  });

  it('marks a score below the pass mark as failed', () => {
    const { svc, school, student } = enrolled();
    const outcome = sit(svc, school, student, 'RUST', 4);
    assert.equal(outcome.score, 40);
    assert.equal(outcome.letter, 'F');
    assert.equal(outcome.passed, false);
  });

  it('lets a retake supersede even when it is worse', () => {
    const { svc, school, student } = enrolled();
    sit(svc, school, student, 'RUST', 9);
    const retake = sit(svc, school, student, 'RUST', 3);

    assert.equal(retake.attemptNumber, 2);
    assert.equal(retake.score, 30);
    assert.equal(retake.previousScore, 90);
    assert.equal(retake.bestScore, 90, 'history keeps the best; the latest is what stands');
    assert.equal(svc.store.school(school).liveScore(student, code('RUST')), 30);
  });

  it('allows unlimited retakes, keeping every attempt', () => {
    const { svc, school, student } = enrolled();
    for (const right of [1, 2, 3, 4, 5]) sit(svc, school, student, 'RUST', right);

    const log = svc.store.school(school).attempts(student, code('RUST'));
    assert.equal(log?.count, 5);
    assert.deepEqual(log?.all.map((a) => a.score), [10, 20, 30, 40, 50]);
  });

  it('revokes a graduation when a retake drops below the bar', () => {
    const { svc, school, teacher, student } = enrolled();
    sit(svc, school, student, 'RUST', 8);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));

    const retake = sit(svc, school, student, 'RUST', 2);
    assert.equal(retake.graduationRevoked, true);
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), false);
  });

  it('leaves a graduation alone when the retake still passes', () => {
    const { svc, school, teacher, student } = enrolled();
    sit(svc, school, student, 'RUST', 9);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));

    const retake = sit(svc, school, student, 'RUST', 6);
    assert.equal(retake.graduationRevoked, false);
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), true);
  });

  it('refuses a course the student is not enrolled in', () => {
    const { svc, school, student } = enrolled();
    assert.throws(() => svc.quiz.eligibility(school, student, code('WEB3')), NotEnrolled);
    assert.throws(() => svc.quiz.paper(school, student, code('WEB3')), NotEnrolled);
    assert.throws(() => sit(svc, school, student, 'WEB3', 5), NotEnrolled);
  });

  it('refuses a draft course', () => {
    const { svc, school, student } = enrolled();
    svc.school.createCourse(school, code('COBOL'), 'COBOL Basics', paper(2));
    assert.throws(() => svc.quiz.paper(school, student, code('COBOL')), CourseNotOpen);
  });

  it('refuses a student from another school', () => {
    const { svc, student } = enrolled();
    const other = newSchool(svc, 'Lagos Tech');
    assert.throws(() => svc.quiz.eligibility(other, student, code('RUST')), WrongSchool);
  });

  it('scores an unanswered paper as zero rather than failing', () => {
    const { svc, school, student } = enrolled();
    const outcome = svc.quiz.submit(school, student, code('RUST'), []);
    assert.equal(outcome.score, 0);
    assert.equal(outcome.passed, false);
  });
});

describe('Editing a grading scale', () => {
  const assigned = () => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);
    return { svc, school, teacher, student };
  };

  const simple = (passMark: number) => [band('A', 'Pass', passMark, 100), band('F', 'Fail', 0, passMark - 1)];

  it('starts every course on the default scale', () => {
    const { svc, school } = assigned();
    const template = svc.grading.template(school, code('RUST'));
    assert.equal(template.passMark, 50);
    assert.equal(template.bands.length, 6);
  });

  it('saves a valid scale and reports the new pass mark', () => {
    const { svc, school, teacher } = assigned();
    const outcome = svc.grading.updateTemplate(school, teacher, code('RUST'), simple(40), 40);

    assert.equal(outcome.passMark, 40);
    assert.deepEqual(outcome.revoked, []);
    assert.equal(svc.grading.template(school, code('RUST')).passMark, 40);
  });

  it('re-grades every existing attempt instantly, because grades are derived', () => {
    const { svc, school, teacher, student } = assigned();
    sit(svc, school, student, 'RUST', 6);
    assert.equal(svc.reporting.courseResult(school, student, code('RUST')).letter, 'D');

    svc.grading.updateTemplate(school, teacher, code('RUST'), simple(60), 60);
    assert.equal(svc.reporting.courseResult(school, student, code('RUST')).letter, 'A');
  });

  it('revokes exactly the graduations the new pass mark strands', () => {
    const { svc, school, teacher } = assigned();
    const low = studentIn(svc, school, 'Dami Ola', ['RUST']);
    const high = studentIn(svc, school, 'Bisi Eze', ['RUST']);
    sit(svc, school, low, 'RUST', 6);
    sit(svc, school, high, 'RUST', 9);
    svc.marking.markGraduated(school, teacher, low, code('RUST'));
    svc.marking.markGraduated(school, teacher, high, code('RUST'));

    const outcome = svc.grading.updateTemplate(school, teacher, code('RUST'), simple(80), 80);

    assert.deepEqual(outcome.revoked, [low]);
    assert.equal(svc.store.school(school).isGraduated(low, code('RUST')), false);
    assert.equal(svc.store.school(school).isGraduated(high, code('RUST')), true);
  });

  it('revokes nothing when the pass mark falls', () => {
    const { svc, school, teacher, student } = assigned();
    sit(svc, school, student, 'RUST', 6);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));

    const outcome = svc.grading.updateTemplate(school, teacher, code('RUST'), simple(30), 30);
    assert.deepEqual(outcome.revoked, []);
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), true);
  });

  it('reports bands no score can reach, without refusing them', () => {
    const { svc, school, teacher } = assigned();
    const outcome = svc.grading.updateTemplate(
      school,
      teacher,
      code('RUST'),
      [band('A', 'Pass', 50, 100), band('D', 'Near', 45, 49), band('F', 'Fail', 0, 44)],
      50,
    );

    assert.deepEqual(outcome.unreachable, ['D']);
    assert.equal(svc.grading.template(school, code('RUST')).bands.length, 3, 'saved anyway');
  });

  it('leaves the course untouched when the scale is rejected', () => {
    const { svc, school, teacher } = assigned();
    const before = svc.grading.template(school, code('RUST'));

    assert.throws(
      () =>
        svc.grading.updateTemplate(
          school,
          teacher,
          code('RUST'),
          [band('A', 'Pass', 80, 100), band('F', 'Fail', 0, 69)],
          80,
        ),
      InvalidTemplate,
    );
    assert.equal(svc.grading.template(school, code('RUST')), before);
  });

  it('explains why a scale was rejected', () => {
    const { svc, school, teacher } = assigned();
    assert.throws(
      () =>
        svc.grading.updateTemplate(
          school,
          teacher,
          code('RUST'),
          [band('A', 'Pass', 80, 100), band('F', 'Fail', 0, 69)],
          80,
        ),
      /70\.\.79/,
    );
  });

  it('refuses a teacher who does not hold the course', () => {
    const { svc, school } = assigned();
    const other = teacherFor(svc, school, 'WEB3', 'Chidi Eze');
    assert.throws(
      () => svc.grading.updateTemplate(school, other, code('RUST'), simple(40), 40),
      NotYourCourse,
    );
    assert.equal(svc.grading.template(school, code('RUST')).passMark, 50);
  });

  it('refuses a teacher from another school before asking what they teach', () => {
    const { svc, teacher } = assigned();
    const other = newSchool(svc, 'Lagos Tech');
    assert.throws(
      () => svc.grading.updateTemplate(other, teacher, code('RUST'), simple(40), 40),
      WrongSchool,
    );
  });
});

describe('Clearing a student to graduate', () => {
  const ready = (right: number) => {
    const svc = services();
    const school = newSchool(svc);
    const teacher = teacherFor(svc, school, 'RUST', 'Bola Ade');
    const student = studentIn(svc, school, 'Dami Ola', ['RUST']);
    sit(svc, school, student, 'RUST', right);
    return { svc, school, teacher, student };
  };

  it('clears a student who met the bar, returning the score', () => {
    const { svc, school, teacher, student } = ready(7);
    assert.equal(svc.marking.markGraduated(school, teacher, student, code('RUST')), 70);
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), true);
  });

  it('clears a student sitting exactly on the pass mark', () => {
    const { svc, school, teacher, student } = ready(5);
    assert.equal(svc.marking.markGraduated(school, teacher, student, code('RUST')), 50);
  });

  it('refuses below the pass mark, naming both numbers', () => {
    const { svc, school, teacher, student } = ready(4);
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, student, code('RUST')),
      BelowPassMark,
    );
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, student, code('RUST')),
      /score 40 is below the pass mark of 50/,
    );
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), false);
  });

  it('refuses a student who has not sat the quiz', () => {
    const { svc, school, teacher } = ready(7);
    const fresh = studentIn(svc, school, 'Bisi Eze', ['RUST']);
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, fresh, code('RUST')),
      NoAttempt,
    );
  });

  it('refuses a student not enrolled in the course', () => {
    const { svc, school, teacher } = ready(7);
    const outsider = studentIn(svc, school, 'Bisi Eze', ['WEB3']);
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, outsider, code('RUST')),
      NotEnrolled,
    );
  });

  it('refuses a teacher who does not hold the course', () => {
    const { svc, school, student } = ready(7);
    const other = teacherFor(svc, school, 'WEB3', 'Chidi Eze');
    assert.throws(
      () => svc.marking.markGraduated(school, other, student, code('RUST')),
      NotYourCourse,
    );
  });

  it('refuses to clear the same student twice', () => {
    const { svc, school, teacher, student } = ready(7);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, student, code('RUST')),
      AlreadyGraduated,
    );
  });

  it('lets the same teacher take a clearance back', () => {
    const { svc, school, teacher, student } = ready(7);
    svc.marking.markGraduated(school, teacher, student, code('RUST'));
    svc.marking.revokeGraduation(school, teacher, student, code('RUST'));
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), false);

    // And clearing again afterwards works.
    assert.equal(svc.marking.markGraduated(school, teacher, student, code('RUST')), 70);
  });

  it('refuses to revoke a clearance nobody holds', () => {
    const { svc, school, teacher, student } = ready(7);
    assert.throws(
      () => svc.marking.revokeGraduation(school, teacher, student, code('RUST')),
      NotGraduated,
    );
  });

  it('refuses a revoke by a teacher who does not hold the course', () => {
    const { svc, school, teacher, student } = ready(7);
    const other = teacherFor(svc, school, 'WEB3', 'Chidi Eze');
    svc.marking.markGraduated(school, teacher, student, code('RUST'));
    assert.throws(
      () => svc.marking.revokeGraduation(school, other, student, code('RUST')),
      NotYourCourse,
    );
    assert.equal(svc.store.school(school).isGraduated(student, code('RUST')), true);
  });

  it('refuses a teacher from another school', () => {
    const { svc, teacher, student } = ready(7);
    const other = newSchool(svc, 'Lagos Tech');
    assert.throws(
      () => svc.marking.markGraduated(other, teacher, student, code('RUST')),
      WrongSchool,
    );
  });

  it('names a student who does not exist', () => {
    const { svc, school, teacher } = ready(7);
    assert.throws(
      () => svc.marking.markGraduated(school, teacher, studentId(99), code('RUST')),
      StudentNotFound,
    );
  });
});
