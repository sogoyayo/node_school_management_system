/**
 * The rules behind the service contracts.
 *
 * Each implementation holds the store rather than taking it per call, so one
 * operation cannot accidentally straddle two registries. They are not
 * exported from the package barrel — callers reach them through
 * {@link makeServices}, so nothing outside names a concrete class.
 */

import {
  POINTS_PER_QUESTION,
  QUESTIONS_PER_COURSE,
  isOpen,
  makeCourse,
  score as scoreCourse,
  state,
  type CourseState,
} from '../domain/course.js';
import {
  buildTemplate,
  gradeFor,
  passed,
  topLetter,
  unreachableBands,
  type Band,
  type GradingTemplate,
} from '../domain/grade.js';
import type { CourseCode, SchoolCode, StudentId, TeacherId } from '../domain/ids.js';
import {
  MAX_ENROLMENTS,
  addEnrolment,
  isEnrolledIn,
  hasRoom,
  makeStudent,
  removeEnrolment,
  type Contact,
} from '../domain/people.js';
import type { Answer, Question } from '../domain/question.js';
import * as validate from '../domain/validation.js';
import {
  AlreadyEnrolled,
  AlreadyGraduated,
  AppError,
  BelowPassMark,
  CourseAlreadyAssigned,
  CourseNotAssigned,
  CourseNotOpen,
  DuplicateCourse,
  EnrollmentLimit,
  InvalidTemplate,
  NoAttempt,
  NotEnrolled,
  NotGraduated,
  NotYourCourse,
  TemplateError,
  ValidationError,
  WrongSchoolCode,
} from '../errors.js';
import { catalogue } from '../seed.js';
import { School, type SchoolStore } from '../store.js';
import type {
  AssignmentService,
  CourseResult,
  CreatedSchool,
  EnrollmentService,
  GradingService,
  MarkingService,
  NewSchool,
  QuizOutcome,
  QuizService,
  RegistrationService,
  ReportingService,
  RosterRow,
  SchoolService,
  StudentReport,
  TemplateOutcome,
} from './types.js';

/** Lifts a field-validation message into an application error. */
function check(message: string | null): void {
  if (message !== null) throw new ValidationError(message);
}

function validateContact(contact: Contact): void {
  check(validate.personName(contact.name));
  check(validate.email(contact.email));
  check(validate.phone(contact.phone));
}

/**
 * The permission check behind "a Rust teacher cannot touch Solidity".
 *
 * Shared by the two things a teacher can do, so the rule is written once.
 * Note the order: an outsider's ID is refused as WrongSchool before we ever
 * ask whether they teach the course, so a cross-tenant probe learns nothing.
 */
function ensureCourseOwner(
  store: SchoolStore,
  school: SchoolCode,
  teacher: TeacherId,
  course: CourseCode,
): void {
  store.assertTeacherAt(teacher, school);
  const found = store.school(school);
  found.teacher(teacher);
  found.course(course);
  if (!found.teaches(teacher, course)) throw new NotYourCourse(teacher, course);
}

class DefaultSchoolService implements SchoolService {
  constructor(private readonly store: SchoolStore) {}

  create(request: NewSchool): CreatedSchool {
    check(validate.schoolName(request.name.trim()));
    check(validate.address(request.address.trim()));
    validateContact(request.owner);

    const manager = { id: this.store.nextManagerId(), contact: request.owner };
    const code = this.store.freshSchoolCode();
    const courses = catalogue();

    this.store.insertSchool(
      new School(code, request.name.trim(), request.address.trim(), manager, courses),
    );
    return { code, manager: manager.id, seededCourses: courses.length };
  }

  createCourse(
    school: SchoolCode,
    code: CourseCode,
    title: string,
    questions: readonly Question[],
  ): CourseState {
    check(validate.courseTitle(title.trim()));

    const found = this.store.school(school);
    if (found.hasCourse(code)) throw new DuplicateCourse(code);

    const course = makeCourse(code, title.trim(), questions);
    found.addCourse(course);
    return state(course);
  }
}

class DefaultRegistrationService implements RegistrationService {
  constructor(private readonly store: SchoolStore) {}

  verifySchoolCode(code: SchoolCode): SchoolCode {
    try {
      return this.store.school(code).code;
    } catch {
      throw new WrongSchoolCode();
    }
  }

  addTeacher(school: SchoolCode, contact: Contact): TeacherId {
    validateContact(contact);
    this.store.school(school); // fail before allocating an ID

    const id = this.store.nextTeacherId();
    this.store.addTeacher(school, { id, contact });
    return id;
  }

  addStudent(school: SchoolCode, contact: Contact): StudentId {
    validateContact(contact);
    this.store.school(school);

    const id = this.store.nextStudentId();
    this.store.addStudent(school, makeStudent(id, contact));
    return id;
  }
}

class DefaultAssignmentService implements AssignmentService {
  constructor(private readonly store: SchoolStore) {}

  assign(school: SchoolCode, teacher: TeacherId, course: CourseCode): void {
    this.store.assertTeacherAt(teacher, school);

    const found = this.store.school(school);
    found.teacher(teacher);
    const existing = found.course(course).teacher;

    if (existing) throw new CourseAlreadyAssigned(course, existing);
    this.store.link(school, teacher, course);
  }

  unassign(school: SchoolCode, course: CourseCode): TeacherId {
    this.store.school(school).course(course);

    const previous = this.store.unlink(school, course);
    if (!previous) throw new CourseNotAssigned(course);
    return previous;
  }
}

class DefaultEnrollmentService implements EnrollmentService {
  constructor(private readonly store: SchoolStore) {}

  enroll(school: SchoolCode, student: StudentId, course: CourseCode): void {
    this.store.assertStudentAt(student, school);

    const found = this.store.school(school);
    const subject = found.course(course);
    if (!isOpen(subject)) {
      throw new CourseNotOpen(course, subject.questions.length, QUESTIONS_PER_COURSE);
    }

    const learner = found.student(student);
    if (isEnrolledIn(learner, course)) throw new AlreadyEnrolled(course);
    if (!hasRoom(learner)) throw new EnrollmentLimit(MAX_ENROLMENTS);

    addEnrolment(learner, course);
  }

  drop(school: SchoolCode, student: StudentId, course: CourseCode): void {
    this.store.assertStudentAt(student, school);

    const found = this.store.school(school);
    const learner = found.student(student);

    if (!removeEnrolment(learner, course)) throw new NotEnrolled(student, course);
    found.forgetRecord(student, course);
  }
}

class DefaultQuizService implements QuizService {
  constructor(private readonly store: SchoolStore) {}

  eligibility(school: SchoolCode, student: StudentId, course: CourseCode): void {
    this.store.assertStudentAt(student, school);

    const found = this.store.school(school);
    const subject = found.course(course);
    if (!isOpen(subject)) {
      throw new CourseNotOpen(course, subject.questions.length, QUESTIONS_PER_COURSE);
    }
    if (!isEnrolledIn(found.student(student), course)) {
      throw new NotEnrolled(student, course);
    }
  }

  paper(school: SchoolCode, student: StudentId, course: CourseCode): readonly Question[] {
    this.eligibility(school, student, course);
    return this.store.school(school).course(course).questions;
  }

  nextAttemptNumber(school: SchoolCode, student: StudentId, course: CourseCode): number {
    try {
      return (this.store.school(school).attempts(student, course)?.count ?? 0) + 1;
    } catch (problem) {
      // Nothing has been sat at a school that does not exist.
      if (problem instanceof AppError) return 1;
      throw problem;
    }
  }

  submit(
    school: SchoolCode,
    student: StudentId,
    course: CourseCode,
    answers: readonly Answer[],
  ): QuizOutcome {
    this.eligibility(school, student, course);

    const found = this.store.school(school);
    const subject = found.course(course);

    const score = scoreCourse(subject, answers);
    const previousScore = found.liveScore(student, course);
    const heldGraduation = found.isGraduated(student, course);

    const attempt = found.attemptsMut(student, course).push(answers, score);

    const template = subject.grading;
    const band = gradeFor(template, score);
    const didPass = passed(template, score);
    const best = found.attempts(student, course)?.bestScore ?? score;

    // A retake that drops below the bar takes the clearance with it.
    const graduationRevoked = heldGraduation && !didPass;
    if (graduationRevoked) found.clearGraduated(student, course);

    return {
      attemptNumber: attempt.number,
      score,
      letter: band.letter,
      label: band.label,
      passMark: template.passMark,
      passed: didPass,
      previousScore,
      bestScore: best,
      graduationRevoked,
    };
  }
}

class DefaultGradingService implements GradingService {
  constructor(private readonly store: SchoolStore) {}

  updateTemplate(
    school: SchoolCode,
    teacher: TeacherId,
    course: CourseCode,
    bands: readonly Band[],
    passMark: number,
  ): TemplateOutcome {
    ensureCourseOwner(this.store, school, teacher, course);

    // Build and validate before touching anything, so a rejected scale leaves
    // the course exactly as it was.
    let built: GradingTemplate;
    try {
      built = buildTemplate(bands, passMark);
    } catch (reason) {
      if (reason instanceof TemplateError) throw new InvalidTemplate(reason);
      throw reason;
    }

    const unreachable = unreachableBands(built, POINTS_PER_QUESTION);

    const found = this.store.school(school);
    found.course(course).grading = built;

    // Anyone already cleared who no longer meets the bar loses it.
    const revoked = found
      .graduatesOf(course)
      .filter((student) => (found.liveScore(student, course) ?? -1) < built.passMark);
    for (const student of revoked) found.clearGraduated(student, course);

    return { passMark: built.passMark, revoked, unreachable };
  }

  template(school: SchoolCode, course: CourseCode): GradingTemplate {
    return this.store.school(school).course(course).grading;
  }
}

class DefaultMarkingService implements MarkingService {
  constructor(private readonly store: SchoolStore) {}

  /** Checks the student side of marking: at this school, enrolled, and sat. */
  #ensureExaminable(school: SchoolCode, student: StudentId, course: CourseCode): number {
    this.store.assertStudentAt(student, school);

    const found = this.store.school(school);
    if (!isEnrolledIn(found.student(student), course)) {
      throw new NotEnrolled(student, course);
    }

    const score = found.liveScore(student, course);
    if (score === null) throw new NoAttempt(student, course);
    return score;
  }

  markGraduated(
    school: SchoolCode,
    teacher: TeacherId,
    student: StudentId,
    course: CourseCode,
  ): number {
    ensureCourseOwner(this.store, school, teacher, course);
    const score = this.#ensureExaminable(school, student, course);

    const found = this.store.school(school);
    if (found.isGraduated(student, course)) throw new AlreadyGraduated(student, course);

    const required = found.course(course).grading.passMark;
    if (score < required) throw new BelowPassMark(score, required);

    found.setGraduated(student, course);
    return score;
  }

  revokeGraduation(
    school: SchoolCode,
    teacher: TeacherId,
    student: StudentId,
    course: CourseCode,
  ): void {
    ensureCourseOwner(this.store, school, teacher, course);
    this.store.assertStudentAt(student, school);

    const found = this.store.school(school);
    found.student(student);

    if (!found.clearGraduated(student, course)) throw new NotGraduated(student, course);
  }
}

class DefaultReportingService implements ReportingService {
  constructor(private readonly store: SchoolStore) {}

  courseResult(school: SchoolCode, student: StudentId, course: CourseCode): CourseResult {
    const found = this.store.school(school);
    const subject = found.course(course);
    const log = found.attempts(student, course);

    const score = log?.liveScore ?? null;
    const band = score === null ? null : gradeFor(subject.grading, score);

    return {
      course,
      title: subject.title,
      teacher: subject.teacher,
      attempts: log?.count ?? 0,
      score,
      best: log?.bestScore ?? null,
      letter: band?.letter ?? null,
      label: band?.label ?? null,
      passMark: subject.grading.passMark,
      passed: score !== null && passed(subject.grading, score),
      graduated: found.isGraduated(student, course),
    };
  }

  studentReport(school: SchoolCode, student: StudentId): StudentReport {
    this.store.assertStudentAt(student, school);
    const found = this.store.school(school);
    const learner = found.student(student);

    const results = learner.enrolments.map((code) =>
      this.courseResult(school, student, code),
    );

    const outstanding: string[] = [];
    if (results.length === 0) outstanding.push('not enrolled in any course');
    for (const result of results) {
      if (result.graduated) continue;
      if (result.score === null) {
        outstanding.push(`${result.course} — quiz not sat yet`);
      } else if (result.score < result.passMark) {
        outstanding.push(
          `${result.course} — scored ${result.score}, below the pass mark of ${result.passMark}`,
        );
      } else {
        outstanding.push(
          `${result.course} — passed with ${result.score}, awaiting the teacher's clearance`,
        );
      }
    }

    return {
      student,
      name: learner.contact.name,
      results,
      graduated: results.length > 0 && outstanding.length === 0,
      outstanding,
    };
  }

  schoolRoll(school: SchoolCode): readonly StudentReport[] {
    return this.store
      .school(school)
      .studentsSorted.map((s) => this.studentReport(school, s.id));
  }

  courseResults(school: SchoolCode, course: CourseCode): readonly RosterRow[] {
    const found = this.store.school(school);
    found.course(course);

    return found.roster(course).map((s) => ({
      student: s.id,
      name: s.contact.name,
      result: this.courseResult(school, s.id, course),
    }));
  }
}

/** The service layer, assembled over one store. */
export interface Services {
  readonly store: SchoolStore;
  readonly school: SchoolService;
  readonly registration: RegistrationService;
  readonly assignment: AssignmentService;
  readonly enrollment: EnrollmentService;
  readonly quiz: QuizService;
  readonly grading: GradingService;
  readonly marking: MarkingService;
  readonly reporting: ReportingService;
}

/**
 * Hand-wired on purpose. With eight collaborators and one implementation of
 * each, a DI container would add a framework and a lifecycle to learn without
 * removing a line of this function.
 */
export function makeServices(store: SchoolStore): Services {
  return {
    store,
    school: new DefaultSchoolService(store),
    registration: new DefaultRegistrationService(store),
    assignment: new DefaultAssignmentService(store),
    enrollment: new DefaultEnrollmentService(store),
    quiz: new DefaultQuizService(store),
    grading: new DefaultGradingService(store),
    marking: new DefaultMarkingService(store),
    reporting: new DefaultReportingService(store),
  };
}

export { topLetter };
