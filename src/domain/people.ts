/**
 * The three kinds of person in a school.
 *
 * They share a {@link Contact} rather than repeating three identical
 * name/email/phone triples, so a change to what "contact details" means
 * happens once.
 */

import type { CourseCode, ManagerId, StudentId, TeacherId } from './ids.js';

/** How many courses one student may hold at a time. */
export const MAX_ENROLMENTS = 2;

export interface Contact {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
}

/** The sole owner of a school. Created with it and not transferable. */
export interface Manager {
  readonly id: ManagerId;
  readonly contact: Contact;
}

export interface Teacher {
  readonly id: TeacherId;
  readonly contact: Contact;
}

export interface Student {
  readonly id: StudentId;
  readonly contact: Contact;
  /** Private by convention; go through the helpers below. */
  enrolments: readonly CourseCode[];
}

export const makeStudent = (id: StudentId, contact: Contact): Student => ({
  id,
  contact,
  enrolments: [],
});

export const isEnrolledIn = (student: Student, code: CourseCode): boolean =>
  student.enrolments.includes(code);

export const hasRoom = (student: Student): boolean =>
  student.enrolments.length < MAX_ENROLMENTS;

/**
 * Adds a course. Returns `false` if the student is full or already holds it —
 * the caller turns that into the right error, since only it knows which of the
 * two happened.
 */
export function addEnrolment(student: Student, code: CourseCode): boolean {
  if (!hasRoom(student) || isEnrolledIn(student, code)) return false;
  student.enrolments = [...student.enrolments, code];
  return true;
}

export function removeEnrolment(student: Student, code: CourseCode): boolean {
  if (!isEnrolledIn(student, code)) return false;
  student.enrolments = student.enrolments.filter((c) => c !== code);
  return true;
}
