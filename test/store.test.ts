import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { makeCourse } from '../src/domain/course.js';
import { managerId, schoolCode, studentId, teacherId } from '../src/domain/ids.js';
import { addEnrolment, makeStudent } from '../src/domain/people.js';
import { trueFalse } from '../src/domain/question.js';
import {
  CourseNotFound,
  ManagerNotFound,
  SchoolNotFound,
  StudentNotFound,
  TeacherNotFound,
  WrongSchool,
} from '../src/errors.js';
import { catalogue } from '../src/seed.js';
import { Registry, School } from '../src/store.js';
import { code, contact } from './fixtures.js';

const manager = (n: number) => ({ id: managerId(n), contact: contact('Ada Obi') });
const teacher = (n: number) => ({ id: teacherId(n), contact: contact('Bola Ade') });
const student = (n: number, name = 'Dami Ola') => makeStudent(studentId(n), contact(name));

const school = (n = 1000) =>
  new School(schoolCode(n), 'Web3 Academy', '12 Admiralty Way, Lekki', manager(1), catalogue());

describe('A school', () => {
  it('opens with the seeded catalogue and nobody in it', () => {
    const s = school();
    assert.equal(s.courseCount, 5);
    assert.equal(s.teacherCount, 0);
    assert.equal(s.studentCount, 0);
  });

  it('keeps the identity it was created with', () => {
    const s = school(7314);
    assert.equal(s.code, schoolCode(7314));
    assert.equal(s.name, 'Web3 Academy');
    assert.equal(s.address, '12 Admiralty Way, Lekki');
    assert.equal(s.manager.id, managerId(1));
  });

  it('finds what it holds and names what it does not', () => {
    const s = school();
    assert.equal(s.course(code('RUST')).title, 'Rust Programming');
    assert.equal(s.hasCourse(code('RUST')), true);
    assert.equal(s.hasCourse(code('COBOL')), false);
    assert.throws(() => s.course(code('COBOL')), CourseNotFound);
    assert.throws(() => s.teacher(teacherId(9)), TeacherNotFound);
    assert.throws(() => s.student(studentId(9)), StudentNotFound);
  });

  it('lists courses alphabetically and people by ID number', () => {
    const s = school();
    assert.deepEqual(s.coursesSorted.map((c) => c.code), [
      'PROMPT', 'RUST', 'SOLIDITY', 'WEB2', 'WEB3',
    ]);

    for (const n of [3, 1, 12, 2]) {
      s.addTeacher(teacher(n));
      s.addStudent(student(n));
    }
    assert.deepEqual(s.teachersSorted.map((t) => t.id), [
      'TCH-001', 'TCH-002', 'TCH-003', 'TCH-012',
    ]);
    assert.deepEqual(s.studentsSorted.map((t) => t.id), [
      'STU-001', 'STU-002', 'STU-003', 'STU-012',
    ]);
  });

  it('accepts a course the manager authored', () => {
    const s = school();
    s.addCourse(makeCourse(code('COBOL'), 'COBOL Basics', [trueFalse('statement', true)]));
    assert.equal(s.courseCount, 6);
    assert.equal(s.course(code('COBOL')).title, 'COBOL Basics');
  });

  describe('teacher-to-course links', () => {
    it('sets the course teacher and the reverse index together', () => {
      const s = school();
      s.addTeacher(teacher(1));
      s.linkTeacher(teacherId(1), code('RUST'));

      assert.equal(s.course(code('RUST')).teacher, teacherId(1));
      assert.equal(s.teaches(teacherId(1), code('RUST')), true);
      assert.deepEqual(s.coursesOf(teacherId(1)).map((c) => c.code), ['RUST']);
    });

    it('lets one teacher hold several courses, listed in order', () => {
      const s = school();
      s.linkTeacher(teacherId(1), code('WEB3'));
      s.linkTeacher(teacherId(1), code('RUST'));
      assert.deepEqual(s.coursesOf(teacherId(1)).map((c) => c.code), ['RUST', 'WEB3']);
    });

    it('clears both sides on unlink, and reports who held it', () => {
      const s = school();
      s.linkTeacher(teacherId(1), code('RUST'));
      assert.equal(s.unlinkTeacher(code('RUST')), teacherId(1));
      assert.equal(s.course(code('RUST')).teacher, null);
      assert.equal(s.teaches(teacherId(1), code('RUST')), false);
      assert.deepEqual(s.coursesOf(teacherId(1)), []);
    });

    it('reports nothing when unlinking a free or unknown course', () => {
      const s = school();
      assert.equal(s.unlinkTeacher(code('RUST')), null);
      assert.equal(s.unlinkTeacher(code('COBOL')), null);
    });

    it('ignores a link to a course this school does not have', () => {
      const s = school();
      s.linkTeacher(teacherId(1), code('COBOL'));
      assert.equal(s.teaches(teacherId(1), code('COBOL')), false);
    });

    it('reports no courses for a teacher who holds none', () => {
      assert.deepEqual(school().coursesOf(teacherId(42)), []);
    });
  });

  it('builds a roster from enrolments, in ID order', () => {
    const s = school();
    const [one, two, three] = [student(2, 'Bisi'), student(1, 'Ada'), student(3, 'Chidi')];
    for (const who of [one, two, three]) s.addStudent(who);
    addEnrolment(one, code('RUST'));
    addEnrolment(two, code('RUST'));
    addEnrolment(three, code('WEB3'));

    assert.deepEqual(s.roster(code('RUST')).map((x) => x.id), ['STU-001', 'STU-002']);
    assert.deepEqual(s.roster(code('PROMPT')), []);
  });

  describe('attempts', () => {
    it('reports nothing before the first sitting', () => {
      const s = school();
      assert.equal(s.attempts(studentId(1), code('RUST')), null);
      assert.equal(s.liveScore(studentId(1), code('RUST')), null);
    });

    it('creates a log on demand and returns the same one thereafter', () => {
      const s = school();
      const log = s.attemptsMut(studentId(1), code('RUST'));
      log.push([], 70);
      assert.equal(s.attemptsMut(studentId(1), code('RUST')), log);
      assert.equal(s.attempts(studentId(1), code('RUST'))?.count, 1);
      assert.equal(s.liveScore(studentId(1), code('RUST')), 70);
    });

    it('keeps each student-course pair separate', () => {
      const s = school();
      s.attemptsMut(studentId(1), code('RUST')).push([], 70);
      s.attemptsMut(studentId(1), code('WEB3')).push([], 30);
      s.attemptsMut(studentId(2), code('RUST')).push([], 90);

      assert.equal(s.liveScore(studentId(1), code('RUST')), 70);
      assert.equal(s.liveScore(studentId(1), code('WEB3')), 30);
      assert.equal(s.liveScore(studentId(2), code('RUST')), 90);
      assert.equal(s.liveScore(studentId(2), code('WEB3')), null);
    });
  });

  describe('graduation marks', () => {
    it('records and clears a mark', () => {
      const s = school();
      assert.equal(s.isGraduated(studentId(1), code('RUST')), false);
      s.setGraduated(studentId(1), code('RUST'));
      assert.equal(s.isGraduated(studentId(1), code('RUST')), true);
      assert.equal(s.clearGraduated(studentId(1), code('RUST')), true);
      assert.equal(s.isGraduated(studentId(1), code('RUST')), false);
    });

    it('reports no change when clearing a mark nobody holds', () => {
      const s = school();
      assert.equal(s.clearGraduated(studentId(1), code('RUST')), false);
      s.setGraduated(studentId(1), code('RUST'));
      assert.equal(s.clearGraduated(studentId(1), code('WEB3')), false);
    });

    it('is idempotent', () => {
      const s = school();
      s.setGraduated(studentId(1), code('RUST'));
      s.setGraduated(studentId(1), code('RUST'));
      assert.deepEqual(s.graduatesOf(code('RUST')), [studentId(1)]);
    });

    it('lists a course’s graduates in ID order', () => {
      const s = school();
      for (const n of [3, 1, 2]) s.setGraduated(studentId(n), code('RUST'));
      s.setGraduated(studentId(4), code('WEB3'));
      assert.deepEqual(s.graduatesOf(code('RUST')), [
        studentId(1), studentId(2), studentId(3),
      ]);
      assert.deepEqual(s.graduatesOf(code('PROMPT')), []);
    });
  });

  it('erases score and graduation together when a course is dropped', () => {
    const s = school();
    s.attemptsMut(studentId(1), code('RUST')).push([], 90);
    s.attemptsMut(studentId(1), code('WEB3')).push([], 80);
    s.setGraduated(studentId(1), code('RUST'));
    s.setGraduated(studentId(1), code('WEB3'));

    s.forgetRecord(studentId(1), code('RUST'));

    assert.equal(s.attempts(studentId(1), code('RUST')), null);
    assert.equal(s.isGraduated(studentId(1), code('RUST')), false);
    assert.equal(s.liveScore(studentId(1), code('WEB3')), 80, 'the other course is untouched');
    assert.equal(s.isGraduated(studentId(1), code('WEB3')), true);
  });

  it('forgets a record that was never there without complaint', () => {
    const s = school();
    s.forgetRecord(studentId(1), code('RUST'));
    assert.equal(s.attempts(studentId(1), code('RUST')), null);
  });
});

describe('The registry', () => {
  it('starts empty', () => {
    const registry = new Registry(1);
    assert.equal(registry.count, 0);
    assert.equal(registry.isEmpty, true);
    assert.deepEqual(registry.schools(), []);
  });

  it('hands out IDs from global counters, one sequence each', () => {
    const registry = new Registry(1);
    assert.equal(registry.nextManagerId(), managerId(1));
    assert.equal(registry.nextTeacherId(), teacherId(1));
    assert.equal(registry.nextStudentId(), studentId(1));
    assert.equal(registry.nextTeacherId(), teacherId(2));
    assert.equal(registry.nextManagerId(), managerId(2));
  });

  it('never repeats a school code', () => {
    const registry = new Registry(7);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const code_ = registry.freshSchoolCode();
      assert.equal(seen.has(code_), false);
      seen.add(code_);
      registry.insertSchool(new School(code_, 'S', 'addr', manager(i + 1), []));
    }
    assert.equal(registry.count, 40);
  });

  it('generates the same codes twice from the same seed', () => {
    const first = new Registry(99).freshSchoolCode();
    const second = new Registry(99).freshSchoolCode();
    assert.equal(first, second);
  });

  it('still terminates when every code is taken', () => {
    const registry = new Registry(5);
    for (let n = 1000; n <= 9999; n++) {
      registry.insertSchool(new School(schoolCode(n), 'S', 'addr', manager(1), []));
    }

    // The random probe cannot find a free code, the linear sweep finds none
    // either, and the call still returns rather than spinning.
    assert.equal(registry.freshSchoolCode(), schoolCode(0));
  });

  it('falls back to a linear sweep when the random probe keeps colliding', () => {
    const registry = new Registry(5);
    for (let n = 1000; n <= 9999; n++) {
      if (n === 4242) continue;
      registry.insertSchool(new School(schoolCode(n), 'S', 'addr', manager(1), []));
    }
    assert.equal(registry.freshSchoolCode(), schoolCode(4242));
  });

  it('produces codes inside the four-digit range', () => {
    const registry = new Registry(3);
    for (let i = 0; i < 200; i++) {
      assert.match(registry.freshSchoolCode(), /^WEB3-\d{4}$/);
    }
  });

  it('stores and finds a school, and names one it does not hold', () => {
    const registry = new Registry(1);
    const s = school(1000);
    registry.insertSchool(s);

    assert.equal(registry.school(schoolCode(1000)), s);
    assert.equal(registry.count, 1);
    assert.equal(registry.isEmpty, false);
    assert.throws(() => registry.school(schoolCode(9999)), SchoolNotFound);
  });

  it('lists schools by code number', () => {
    const registry = new Registry(1);
    for (const [i, n] of [3000, 1000, 2000].entries()) {
      registry.insertSchool(
        new School(schoolCode(n), `S${n}`, 'addr', manager(i + 1), []),
      );
    }
    assert.deepEqual(registry.schools().map((s) => s.code), [
      'WEB3-1000', 'WEB3-2000', 'WEB3-3000',
    ]);
  });

  describe('tenant routing', () => {
    const twoSchools = () => {
      const registry = new Registry(1);
      const a = new School(schoolCode(1000), 'A', 'addr', manager(1), catalogue());
      const b = new School(schoolCode(2000), 'B', 'addr', manager(2), catalogue());
      registry.insertSchool(a);
      registry.insertSchool(b);
      registry.addTeacher(a.code, teacher(1));
      registry.addStudent(a.code, student(1));
      registry.addTeacher(b.code, teacher(2));
      registry.addStudent(b.code, student(2));
      return { registry, a: a.code, b: b.code };
    };

    it('routes a manager, teacher and student to their own school', () => {
      const { registry, a, b } = twoSchools();
      assert.equal(registry.schoolOfManager(managerId(1)), a);
      assert.equal(registry.schoolOfTeacher(teacherId(1)), a);
      assert.equal(registry.schoolOfStudent(studentId(1)), a);
      assert.equal(registry.schoolOfManager(managerId(2)), b);
      assert.equal(registry.schoolOfTeacher(teacherId(2)), b);
      assert.equal(registry.schoolOfStudent(studentId(2)), b);
    });

    it('names an ID it has never seen', () => {
      const { registry } = twoSchools();
      assert.throws(() => registry.schoolOfManager(managerId(99)), ManagerNotFound);
      assert.throws(() => registry.schoolOfTeacher(teacherId(99)), TeacherNotFound);
      assert.throws(() => registry.schoolOfStudent(studentId(99)), StudentNotFound);
    });

    it('passes an ID used at its own school', () => {
      const { registry, a } = twoSchools();
      registry.assertTeacherAt(teacherId(1), a);
      registry.assertStudentAt(studentId(1), a);
    });

    it('refuses an ID used at another school, naming both', () => {
      const { registry, a, b } = twoSchools();
      assert.throws(() => registry.assertTeacherAt(teacherId(1), b), WrongSchool);
      assert.throws(() => registry.assertStudentAt(studentId(1), b), WrongSchool);
      assert.throws(() => registry.assertTeacherAt(teacherId(1), b), /WEB3-1000.*WEB3-2000/);
      assert.throws(() => registry.assertStudentAt(studentId(2), a), WrongSchool);
    });

    it('adds people to the school and the routing index together', () => {
      const { registry, a } = twoSchools();
      assert.equal(registry.school(a).teacherCount, 1);
      assert.equal(registry.school(a).student(studentId(1)).contact.name, 'Dami Ola');
    });
  });

  it('forwards course and link work to the named school', () => {
    const registry = new Registry(1);
    registry.insertSchool(school(1000));
    const at = schoolCode(1000);

    registry.addCourse(at, makeCourse(code('COBOL'), 'COBOL Basics', []));
    assert.equal(registry.school(at).courseCount, 6);

    registry.link(at, teacherId(1), code('RUST'));
    assert.equal(registry.school(at).teaches(teacherId(1), code('RUST')), true);
    assert.equal(registry.unlink(at, code('RUST')), teacherId(1));
    assert.equal(registry.unlink(at, code('RUST')), null);
  });
});
