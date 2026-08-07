/**
 * Storage. Holds state, enforces no business rules.
 *
 * {@link SchoolStore} states exactly what the service layer may ask of
 * storage: lookups, ID allocation, tenant routing, and the mutators that keep
 * the teacher-to-courses index in step. {@link Registry} is the in-memory
 * implementation; nothing above the interface names it.
 */

import { AttemptLog } from './domain/attempt.js';
import type { Course } from './domain/course.js';
import {
  byIdNumber,
  type CourseCode,
  type ManagerId,
  type SchoolCode,
  type StudentId,
  type TeacherId,
} from './domain/ids.js';
import type { Manager, Student, Teacher } from './domain/people.js';
import { isEnrolledIn } from './domain/people.js';
import { CourseNotFound, StudentNotFound, TeacherNotFound } from './errors.js';

/** One tenant. */
export class School {
  readonly #courses = new Map<CourseCode, Course>();
  readonly #teachers = new Map<TeacherId, Teacher>();
  readonly #students = new Map<StudentId, Student>();

  /** "Which courses does this teacher hold?" in O(1) rather than a scan. */
  readonly #teacherCourses = new Map<TeacherId, Set<CourseCode>>();
  readonly #attempts = new Map<StudentId, Map<CourseCode, AttemptLog>>();
  readonly #graduations = new Map<StudentId, Set<CourseCode>>();

  constructor(
    readonly code: SchoolCode,
    readonly name: string,
    readonly address: string,
    /** Set at creation and never transferable — hence no setter. */
    readonly manager: Manager,
    seeded: readonly Course[],
  ) {
    for (const course of seeded) this.#courses.set(course.code, course);
  }

  // ---- lookups ----

  course(code: CourseCode): Course {
    const found = this.#courses.get(code);
    if (!found) throw new CourseNotFound(code);
    return found;
  }

  hasCourse(code: CourseCode): boolean {
    return this.#courses.has(code);
  }

  teacher(id: TeacherId): Teacher {
    const found = this.#teachers.get(id);
    if (!found) throw new TeacherNotFound(id);
    return found;
  }

  student(id: StudentId): Student {
    const found = this.#students.get(id);
    if (!found) throw new StudentNotFound(id);
    return found;
  }

  /** Deterministic order, so every listing renders the same way. */
  get coursesSorted(): readonly Course[] {
    return [...this.#courses.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  get teachersSorted(): readonly Teacher[] {
    return [...this.#teachers.values()].sort((a, b) => byIdNumber(a.id, b.id));
  }

  get studentsSorted(): readonly Student[] {
    return [...this.#students.values()].sort((a, b) => byIdNumber(a.id, b.id));
  }

  get courseCount(): number {
    return this.#courses.size;
  }

  get teacherCount(): number {
    return this.#teachers.size;
  }

  get studentCount(): number {
    return this.#students.size;
  }

  addCourse(course: Course): void {
    this.#courses.set(course.code, course);
  }

  addTeacher(who: Teacher): void {
    this.#teachers.set(who.id, who);
  }

  addStudent(who: Student): void {
    this.#students.set(who.id, who);
  }

  // ---- teacher to course, kept in step ----

  /**
   * Points a course at a teacher and records it in the index. Callers must
   * have checked the course is free; this is storage, not policy.
   */
  linkTeacher(who: TeacherId, what: CourseCode): void {
    const course = this.#courses.get(what);
    if (!course) return;
    course.teacher = who;
    const held = this.#teacherCourses.get(who) ?? new Set<CourseCode>();
    held.add(what);
    this.#teacherCourses.set(who, held);
  }

  unlinkTeacher(what: CourseCode): TeacherId | null {
    const course = this.#courses.get(what);
    if (!course?.teacher) return null;

    const previous = course.teacher;
    course.teacher = null;
    const held = this.#teacherCourses.get(previous);
    if (held) {
      held.delete(what);
      if (held.size === 0) this.#teacherCourses.delete(previous);
    }
    return previous;
  }

  coursesOf(who: TeacherId): readonly Course[] {
    const held = this.#teacherCourses.get(who) ?? new Set<CourseCode>();
    return this.coursesSorted.filter((c) => held.has(c.code));
  }

  teaches(who: TeacherId, what: CourseCode): boolean {
    return this.#teacherCourses.get(who)?.has(what) ?? false;
  }

  /** Students holding a given course, in ID order. */
  roster(what: CourseCode): readonly Student[] {
    return this.studentsSorted.filter((s) => isEnrolledIn(s, what));
  }

  // ---- attempts ----

  attempts(who: StudentId, what: CourseCode): AttemptLog | null {
    return this.#attempts.get(who)?.get(what) ?? null;
  }

  attemptsMut(who: StudentId, what: CourseCode): AttemptLog {
    const theirs = this.#attempts.get(who) ?? new Map<CourseCode, AttemptLog>();
    this.#attempts.set(who, theirs);
    const log = theirs.get(what) ?? new AttemptLog();
    theirs.set(what, log);
    return log;
  }

  liveScore(who: StudentId, what: CourseCode): number | null {
    return this.attempts(who, what)?.liveScore ?? null;
  }

  // ---- graduation marks ----

  isGraduated(who: StudentId, what: CourseCode): boolean {
    return this.#graduations.get(who)?.has(what) ?? false;
  }

  setGraduated(who: StudentId, what: CourseCode): void {
    const held = this.#graduations.get(who) ?? new Set<CourseCode>();
    held.add(what);
    this.#graduations.set(who, held);
  }

  clearGraduated(who: StudentId, what: CourseCode): boolean {
    return this.#graduations.get(who)?.delete(what) ?? false;
  }

  /**
   * Erases a student's history for one course. Used when they drop it:
   * keeping a stale score and graduation mark for a course they no longer hold
   * would let a re-enrolment inherit a grade nobody re-earned.
   */
  forgetRecord(who: StudentId, what: CourseCode): void {
    this.#attempts.get(who)?.delete(what);
    this.clearGraduated(who, what);
  }

  /** Every student currently marked as graduated in a given course. */
  graduatesOf(what: CourseCode): readonly StudentId[] {
    return [...this.#graduations.entries()]
      .filter(([, held]) => held.has(what))
      .map(([who]) => who)
      .sort(byIdNumber);
  }
}

/** The storage boundary the service layer depends on. */
export interface SchoolStore {
  nextManagerId(): ManagerId;
  nextTeacherId(): TeacherId;
  nextStudentId(): StudentId;
  /** A code not already in use. Guaranteed to terminate. */
  freshSchoolCode(): SchoolCode;

  insertSchool(school: School): void;
  school(code: SchoolCode): School;
  readonly count: number;
  readonly isEmpty: boolean;
  schools(): readonly School[];

  schoolOfManager(id: ManagerId): SchoolCode;
  schoolOfTeacher(id: TeacherId): SchoolCode;
  schoolOfStudent(id: StudentId): SchoolCode;

  /**
   * The isolation gate. Every service taking a teacher ID runs this first, so
   * an ID from another tenant is refused even if the menu never offered it.
   */
  assertTeacherAt(id: TeacherId, school: SchoolCode): void;
  assertStudentAt(id: StudentId, school: SchoolCode): void;

  addTeacher(school: SchoolCode, who: Teacher): void;
  addStudent(school: SchoolCode, who: Student): void;
  addCourse(school: SchoolCode, course: Course): void;
  link(school: SchoolCode, who: TeacherId, what: CourseCode): void;
  unlink(school: SchoolCode, what: CourseCode): TeacherId | null;
}
