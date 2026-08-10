import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Course } from '../src/domain/course.js';
import { band, type Band } from '../src/domain/grade.js';
import type {
  CourseCode,
  ManagerId,
  SchoolCode,
  StudentId,
  TeacherId,
} from '../src/domain/ids.js';
import type { Student, Teacher } from '../src/domain/people.js';
import { CourseAlreadyAssigned } from '../src/errors.js';
import { makeServices } from '../src/services/impl.js';
import { Registry, type School, type SchoolStore } from '../src/store.js';
import { code, contact, newSchool, sit, studentIn, teacherFor } from './fixtures.js';

/**
 * Delegates everything, and keeps a log of what it was asked.
 *
 * An interface only earns its place if something other than the original class
 * can sit behind it. This builds the whole service layer over a hand-written
 * store — no {@link Registry} named anywhere above it — and the services work
 * unchanged. If somebody later reaches past the interface for a `Registry`
 * method, this class stops compiling. That is the point.
 */
class RecordingStore implements SchoolStore {
  readonly calls: string[] = [];

  constructor(private readonly delegate: SchoolStore) {}

  #record<T>(name: string, value: T): T {
    this.calls.push(name);
    return value;
  }

  nextManagerId(): ManagerId {
    return this.#record('nextManagerId', this.delegate.nextManagerId());
  }

  nextTeacherId(): TeacherId {
    return this.#record('nextTeacherId', this.delegate.nextTeacherId());
  }

  nextStudentId(): StudentId {
    return this.#record('nextStudentId', this.delegate.nextStudentId());
  }

  freshSchoolCode(): SchoolCode {
    return this.#record('freshSchoolCode', this.delegate.freshSchoolCode());
  }

  insertSchool(school: School): void {
    this.#record('insertSchool', this.delegate.insertSchool(school));
  }

  school(code_: SchoolCode): School {
    return this.#record('school', this.delegate.school(code_));
  }

  get count(): number {
    return this.#record('count', this.delegate.count);
  }

  get isEmpty(): boolean {
    return this.#record('isEmpty', this.delegate.isEmpty);
  }

  schools(): readonly School[] {
    return this.#record('schools', this.delegate.schools());
  }

  schoolOfManager(id: ManagerId): SchoolCode {
    return this.#record('schoolOfManager', this.delegate.schoolOfManager(id));
  }

  schoolOfTeacher(id: TeacherId): SchoolCode {
    return this.#record('schoolOfTeacher', this.delegate.schoolOfTeacher(id));
  }

  schoolOfStudent(id: StudentId): SchoolCode {
    return this.#record('schoolOfStudent', this.delegate.schoolOfStudent(id));
  }

  assertTeacherAt(id: TeacherId, school: SchoolCode): void {
    this.#record('assertTeacherAt', this.delegate.assertTeacherAt(id, school));
  }

  assertStudentAt(id: StudentId, school: SchoolCode): void {
    this.#record('assertStudentAt', this.delegate.assertStudentAt(id, school));
  }

  addTeacher(school: SchoolCode, who: Teacher): void {
    this.#record('addTeacher', this.delegate.addTeacher(school, who));
  }

  addStudent(school: SchoolCode, who: Student): void {
    this.#record('addStudent', this.delegate.addStudent(school, who));
  }

  addCourse(school: SchoolCode, course: Course): void {
    this.#record('addCourse', this.delegate.addCourse(school, course));
  }

  link(school: SchoolCode, who: TeacherId, what: CourseCode): void {
    this.#record('link', this.delegate.link(school, who, what));
  }

  unlink(school: SchoolCode, what: CourseCode): TeacherId | null {
    return this.#record('unlink', this.delegate.unlink(school, what));
  }
}

const over = (store: SchoolStore) => makeServices(store);

describe('The storage seam', () => {
  it('runs the whole service layer over a substituted store', () => {
    const svc = over(new RecordingStore(new Registry(2026)));
    const at = newSchool(svc);
    const teacher = teacherFor(svc, at, 'RUST', 'Bola Ade');
    const student = studentIn(svc, at, 'Dami Ola', ['RUST']);

    assert.equal(sit(svc, at, student, 'RUST', 8).score, 80);
    assert.equal(svc.marking.markGraduated(at, teacher, student, code('RUST')), 80);
    assert.equal(svc.reporting.studentReport(at, student).graduated, true);
  });

  it('really did go through the interface', () => {
    const store = new RecordingStore(new Registry(2026));
    const svc = over(store);
    const at = newSchool(svc);
    teacherFor(svc, at, 'RUST', 'Bola Ade');
    svc.assignment.unassign(at, code('RUST'));

    for (const call of [
      'freshSchoolCode',
      'insertSchool',
      'nextManagerId',
      'nextTeacherId',
      'addTeacher',
      'assertTeacherAt',
      'link',
      'unlink',
    ]) {
      assert.ok(store.calls.includes(call), `${call} did not go through the seam`);
    }
  });

  it('exposes the store it was built over', () => {
    const store = new RecordingStore(new Registry(1));
    assert.equal(over(store).store, store);
  });

  it('keeps the rules above the seam, not inside it', () => {
    const svc = over(new RecordingStore(new Registry(2026)));
    const at = newSchool(svc);
    const first = teacherFor(svc, at, 'RUST', 'Bola Ade');
    const second = svc.registration.addTeacher(at, contact('Chidi Eze'));

    // The store would happily overwrite the link; the service refuses.
    assert.throws(() => svc.assignment.assign(at, second, code('RUST')), CourseAlreadyAssigned);
    assert.equal(svc.store.school(at).course(code('RUST')).teacher, first);
  });
});

describe('Failures that are not refusals', () => {
  /** A store whose lookups fail the way a genuine bug would. */
  class FaultyStore extends RecordingStore {
    override school(): School {
      throw new TypeError('storage is broken');
    }
  }

  it('lets a real bug through rather than reporting "attempt 1"', () => {
    const svc = over(new FaultyStore(new Registry(1)));
    assert.throws(
      () => svc.quiz.nextAttemptNumber('WEB3-1000' as SchoolCode, 'STU-001' as StudentId, code('RUST')),
      TypeError,
    );
  });

  it('lets a real bug through rather than calling a scale invalid', () => {
    const svc = over(new Registry(2026));
    const at = newSchool(svc);
    const teacher = teacherFor(svc, at, 'RUST', 'Bola Ade');

    // Not a badly *shaped* scale — a malformed value. That is a caller bug,
    // and must not be dressed up as a rejected grading template.
    const rogue = [null as unknown as Band, band('F', 'Fail', 0, 49)];
    assert.throws(() => svc.grading.updateTemplate(at, teacher, code('RUST'), rogue, 50), TypeError);
    assert.equal(svc.grading.template(at, code('RUST')).passMark, 50, 'the course is untouched');
  });
});
