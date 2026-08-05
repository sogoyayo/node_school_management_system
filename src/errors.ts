/**
 * Every way this program can refuse to do something.
 *
 * Rust returns `Result<T, AppError>`; the JavaScript equivalent is to throw,
 * so every service throws one of these and callers use `try`/`catch` where
 * Rust used `?`.
 *
 * Each subclass carries the data needed to explain itself. A refusal that
 * reads "score 40 is below the pass mark of 50" is worth ten that read "not
 * allowed".
 */

import type { CourseCode, ManagerId, SchoolCode, StudentId, TeacherId } from './domain/ids.js';

/** Why a grading scale was rejected. */
export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class TooFewBands extends TemplateError {
  constructor(readonly count: number) {
    super(`a grading template needs at least 2 bands, got ${count}`);
  }
}

export class InvertedBand extends TemplateError {
  constructor(readonly letter: string, readonly min: number, readonly max: number) {
    super(`band ${letter} has min ${min} above max ${max}`);
  }
}

export class DuplicateLetter extends TemplateError {
  constructor(readonly letter: string) {
    super(`grade letter ${letter} is used more than once`);
  }
}

export class Gap extends TemplateError {
  constructor(readonly after: number, readonly before: number) {
    super(`gap in the scale: nothing covers ${after + 1}..${before - 1}`);
  }
}

export class Overlap extends TemplateError {
  constructor(readonly upper: string, readonly lower: string, readonly at: number) {
    super(`bands ${upper} and ${lower} both cover score ${at}`);
  }
}

export class MissingFloor extends TemplateError {
  constructor(readonly lowest: number) {
    super(`scale must reach 0, but the lowest band starts at ${lowest}`);
  }
}

export class MissingCeiling extends TemplateError {
  constructor(readonly highest: number) {
    super(`scale must end at exactly 100, but the highest band ends at ${highest}`);
  }
}

export class PassMarkOutOfRange extends TemplateError {
  constructor(readonly passMark: number) {
    super(`pass mark ${passMark} is outside 0..100`);
  }
}

export class PassMarkOffBoundary extends TemplateError {
  constructor(readonly passMark: number, readonly band: string) {
    super(`pass mark ${passMark} falls inside band ${band} instead of on its lower edge`);
  }
}

/** Base of everything the application refuses to do. */
export class AppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** stdin reached EOF (Ctrl-D, or piped input ran dry). */
export class InputClosed extends AppError {
  constructor() {
    super('input stream closed');
  }
}

/**
 * A prompt loop hit its retry ceiling. Structural guard: unreachable in
 * practice, and exists so a logic bug surfaces as an error rather than a hung
 * terminal.
 */
export class TooManyRetries extends AppError {
  constructor(readonly label: string, readonly limit: number) {
    super(`gave up reading "${label}" after ${limit} attempts`);
  }
}

export class SchoolNotFound extends AppError {
  constructor(readonly code: SchoolCode) {
    super(`no school with code ${code}`);
  }
}

export class ManagerNotFound extends AppError {
  constructor(readonly id: ManagerId) {
    super(`no manager with ID ${id}`);
  }
}

export class TeacherNotFound extends AppError {
  constructor(readonly id: TeacherId) {
    super(`no teacher with ID ${id}`);
  }
}

export class StudentNotFound extends AppError {
  constructor(readonly id: StudentId) {
    super(`no student with ID ${id}`);
  }
}

export class CourseNotFound extends AppError {
  constructor(readonly code: CourseCode) {
    super(`no course with code ${code}`);
  }
}

/** An ID that exists, but belongs to a different school. */
export class WrongSchool extends AppError {
  constructor(
    readonly id: string,
    readonly belongsTo: SchoolCode,
    readonly usedAt: SchoolCode,
  ) {
    super(`${id} belongs to school ${belongsTo} and cannot be used at ${usedAt}`);
  }
}

export class WrongSchoolCode extends AppError {
  constructor() {
    super('that school code is not recognised');
  }
}

export class CourseAlreadyAssigned extends AppError {
  constructor(readonly course: CourseCode, readonly teacher: TeacherId) {
    super(`${course} is already assigned to ${teacher} — unassign them first`);
  }
}

export class CourseNotAssigned extends AppError {
  constructor(readonly course: CourseCode) {
    super(`${course} has no teacher assigned`);
  }
}

export class NotYourCourse extends AppError {
  constructor(readonly teacher: TeacherId, readonly course: CourseCode) {
    super(`${teacher} is not the assigned teacher for ${course}`);
  }
}

export class EnrollmentLimit extends AppError {
  constructor(readonly max: number) {
    super(`a student may not hold more than ${max} courses`);
  }
}

export class AlreadyEnrolled extends AppError {
  constructor(readonly course: CourseCode) {
    super(`already enrolled in ${course}`);
  }
}

export class NotEnrolled extends AppError {
  constructor(readonly student: StudentId, readonly course: CourseCode) {
    super(`${student} is not enrolled in ${course}`);
  }
}

export class CourseNotOpen extends AppError {
  constructor(
    readonly course: CourseCode,
    readonly has: number,
    readonly needs: number,
  ) {
    super(`${course} is still a draft — it has ${has} of ${needs} questions`);
  }
}

export class NoAttempt extends AppError {
  constructor(readonly student: StudentId, readonly course: CourseCode) {
    super(`${student} has not sat the ${course} quiz yet`);
  }
}

export class BelowPassMark extends AppError {
  constructor(readonly score: number, readonly required: number) {
    super(`score ${score} is below the pass mark of ${required} — cannot graduate`);
  }
}

export class NotGraduated extends AppError {
  constructor(readonly student: StudentId, readonly course: CourseCode) {
    super(`${student} is not marked as graduated in ${course}`);
  }
}

export class AlreadyGraduated extends AppError {
  constructor(readonly student: StudentId, readonly course: CourseCode) {
    super(`${student} is already marked as graduated in ${course}`);
  }
}

export class InvalidTemplate extends AppError {
  constructor(readonly reason: TemplateError) {
    super(`invalid grading template: ${reason.message}`);
  }
}

export class DuplicateCourse extends AppError {
  constructor(readonly code: CourseCode) {
    super(`this school already has a course ${code}`);
  }
}

export class ValidationError extends AppError {}
