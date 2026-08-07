/**
 * The service contracts.
 *
 * Every use case and every business rule lives behind one of these
 * interfaces. The CLI and the tests depend on the interface; the
 * implementations in this package are the only things that touch a store
 * directly.
 */

import type { CourseState } from '../domain/course.js';
import type { CourseCode, ManagerId, SchoolCode } from '../domain/ids.js';
import type { Contact } from '../domain/people.js';
import type { Question } from '../domain/question.js';

export interface NewSchool {
  readonly name: string;
  readonly address: string;
  readonly owner: Contact;
}

export interface CreatedSchool {
  readonly code: SchoolCode;
  readonly manager: ManagerId;
  readonly seededCourses: number;
}

/**
 * Creating a school, and with it its one manager.
 *
 * The manager is built as part of the school and there is no method here to
 * replace them, so "exactly one manager per school, non-transferable" is a
 * rule with no way to be broken rather than one that gets checked.
 */
export interface SchoolService {
  create(request: NewSchool): CreatedSchool;

  /**
   * Adds a course the manager authored. It arrives as a draft unless it
   * already carries a full question set, and a draft can be neither enrolled
   * in nor examined.
   */
  createCourse(
    school: SchoolCode,
    code: CourseCode,
    title: string,
    questions: readonly Question[],
  ): CourseState;
}
