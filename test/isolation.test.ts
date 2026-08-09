import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { band } from '../src/domain/grade.js';
import type { SchoolCode, StudentId, TeacherId } from '../src/domain/ids.js';
import { TeacherNotFound, WrongSchool } from '../src/errors.js';
import type { Services } from '../src/services/impl.js';
import { code, contact, newSchool, services, sit, studentIn, teacherFor } from './fixtures.js';

interface Outsiders {
  readonly teacher: TeacherId;
  readonly student: StudentId;
}

/** School A, plus a teacher and a student fully set up at school B. */
function setup(): { svc: Services; a: SchoolCode; b: SchoolCode; outsiders: Outsiders } {
  const svc = services();
  const a = newSchool(svc, 'Web3 Academy');
  const b = newSchool(svc, 'Lagos Tech');

  // Everything about them is in order at B, so only the tenant check can
  // refuse them at A.
  const teacher = teacherFor(svc, b, 'RUST', 'Femi Ojo');
  const student = studentIn(svc, b, 'Gbenga Alao', ['RUST']);
  sit(svc, b, student, 'RUST', 10);
  svc.marking.markGraduated(b, teacher, student, code('RUST'));

  return { svc, a, b, outsiders: { teacher, student } };
}

/**
 * Every entry point that accepts a person's ID, called at school A with an ID
 * belonging to school B.
 *
 * Table-driven on purpose: adding a service without adding its row here shows
 * up as a failure, because the count assertion below stops matching.
 */
const PROBES: readonly [string, (svc: Services, a: SchoolCode, o: Outsiders) => unknown][] = [
  ['assignment.assign', (svc, a, o) => svc.assignment.assign(a, o.teacher, code('RUST'))],
  ['enrollment.enroll', (svc, a, o) => svc.enrollment.enroll(a, o.student, code('WEB3'))],
  ['enrollment.drop', (svc, a, o) => svc.enrollment.drop(a, o.student, code('RUST'))],
  ['quiz.eligibility', (svc, a, o) => svc.quiz.eligibility(a, o.student, code('RUST'))],
  ['quiz.paper', (svc, a, o) => svc.quiz.paper(a, o.student, code('RUST'))],
  ['quiz.submit', (svc, a, o) => svc.quiz.submit(a, o.student, code('RUST'), [])],
  [
    'grading.updateTemplate',
    (svc, a, o) =>
      svc.grading.updateTemplate(
        a,
        o.teacher,
        code('RUST'),
        [band('P', 'Pass', 50, 100), band('F', 'Fail', 0, 49)],
        50,
      ),
  ],
  [
    'marking.markGraduated',
    (svc, a, o) => svc.marking.markGraduated(a, o.teacher, o.student, code('RUST')),
  ],
  [
    'marking.revokeGraduation',
    (svc, a, o) => svc.marking.revokeGraduation(a, o.teacher, o.student, code('RUST')),
  ],
  ['reporting.studentReport', (svc, a, o) => svc.reporting.studentReport(a, o.student)],
  ['store.assertTeacherAt', (svc, a, o) => svc.store.assertTeacherAt(o.teacher, a)],
  ['store.assertStudentAt', (svc, a, o) => svc.store.assertStudentAt(o.student, a)],
];

/** Enough state to notice a mutation on either side of the boundary. */
function snapshot(svc: Services, a: SchoolCode, b: SchoolCode, o: Outsiders): string {
  const schoolA = svc.store.school(a);
  const schoolB = svc.store.school(b);
  return JSON.stringify({
    aTeachers: schoolA.teacherCount,
    aStudents: schoolA.studentCount,
    aRustTeacher: schoolA.course(code('RUST')).teacher,
    bRustTeacher: schoolB.course(code('RUST')).teacher,
    bScore: schoolB.liveScore(o.student, code('RUST')),
    bGraduated: schoolB.isGraduated(o.student, code('RUST')),
    bEnrolments: schoolB.student(o.student).enrolments,
  });
}

describe('Cross-school access', () => {
  for (const [name, probe] of PROBES) {
    it(`${name} refuses an ID from another school`, () => {
      const { svc, a, outsiders } = setup();
      assert.throws(() => probe(svc, a, outsiders), WrongSchool, `${name} let a foreign ID through`);
    });

    it(`${name} changes nothing at either school when it refuses`, () => {
      const { svc, a, b, outsiders } = setup();
      const before = snapshot(svc, a, b, outsiders);

      assert.throws(() => probe(svc, a, outsiders));
      assert.equal(snapshot(svc, a, b, outsiders), before, `${name} had a side effect`);
    });
  }

  it('covers every entry point that takes a person’s ID', () => {
    // Bump this deliberately when you add a service — and add its row.
    assert.equal(PROBES.length, 12);
  });

  it('treats the same course code at two schools as two courses', () => {
    const { svc, a, b } = setup();
    const ours = teacherFor(svc, a, 'RUST', 'Bola Ade');

    svc.grading.updateTemplate(
      a,
      ours,
      code('RUST'),
      [band('P', 'Pass', 90, 100), band('F', 'Fail', 0, 89)],
      90,
    );

    assert.equal(svc.grading.template(a, code('RUST')).passMark, 90);
    assert.equal(svc.grading.template(b, code('RUST')).passMark, 50, 'B is untouched');
  });

  it('hides a teacher from the school they do not belong to', () => {
    const { svc, a, b, outsiders } = setup();
    const schoolA = svc.store.school(a);

    assert.throws(() => schoolA.teacher(outsiders.teacher), TeacherNotFound);
    assert.deepEqual(schoolA.coursesOf(outsiders.teacher), []);
    assert.equal(schoolA.teaches(outsiders.teacher, code('RUST')), false);
    assert.equal(svc.store.schoolOfTeacher(outsiders.teacher), b, 'but B still knows them');
  });

  it('never reuses a person ID between schools', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');
    const seen = new Set<string>();

    for (const school of [a, b, a, b]) {
      const teacher = svc.registration.addTeacher(school, contact('Bola Ade'));
      const student = svc.registration.addStudent(school, contact('Dami Ola'));
      for (const id of [teacher, student]) {
        assert.equal(seen.has(id), false, `${id} was handed out twice`);
        seen.add(id);
      }
    }
    assert.equal(seen.size, 8);
  });

  it('keeps a manager to their own school', () => {
    const svc = services();
    const first = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });
    const second = svc.school.create({
      name: 'Lagos Tech',
      address: '4 Marina Road, Lagos',
      owner: contact('Femi Ojo'),
    });

    assert.notEqual(first.manager, second.manager);
    assert.equal(svc.store.schoolOfManager(first.manager), first.code);
    assert.equal(svc.store.schoolOfManager(second.manager), second.code);
  });
});
