/**
 * The service contracts.
 *
 * Every use case and every business rule lives behind one of these
 * interfaces. The CLI and the tests depend on the interface; the
 * implementations in this package are the only things that touch a store
 * directly.
 */

import type { CourseState } from '../domain/course.js';
import type { Band, GradingTemplate } from '../domain/grade.js';
import type {
  CourseCode,
  ManagerId,
  SchoolCode,
  StudentId,
  TeacherId,
} from '../domain/ids.js';
import type { Contact } from '../domain/people.js';
import type { Answer, Question } from '../domain/question.js';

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

/**
 * Teachers and students joining a school.
 *
 * Both routes — the manager adding somebody, or somebody registering
 * themselves with the school's code — end in the same method.
 */
export interface RegistrationService {
  /** The gate for self-registration: does this code name a real school? */
  verifySchoolCode(code: SchoolCode): SchoolCode;
  addTeacher(school: SchoolCode, contact: Contact): TeacherId;
  addStudent(school: SchoolCode, contact: Contact): StudentId;
}

/**
 * Putting a teacher in charge of a course.
 *
 * A course has at most one teacher; a teacher may hold any number. Handing a
 * course over takes two deliberate steps, so nobody loses one by accident.
 */
export interface AssignmentService {
  assign(school: SchoolCode, teacher: TeacherId, course: CourseCode): void;
  /** Frees a course, reporting who held it. */
  unassign(school: SchoolCode, course: CourseCode): TeacherId;
}

/** Students taking courses: one or two, never three, and only open ones. */
export interface EnrollmentService {
  enroll(school: SchoolCode, student: StudentId, course: CourseCode): void;
  /**
   * Drops a course and erases its record — a score and a graduation mark for a
   * course you no longer hold would be inherited by a later re-enrolment
   * nobody re-earned.
   */
  drop(school: SchoolCode, student: StudentId, course: CourseCode): void;
}

export interface QuizOutcome {
  readonly attemptNumber: number;
  readonly score: number;
  readonly letter: string;
  readonly label: string;
  readonly passMark: number;
  readonly passed: boolean;
  /** The score this sitting replaced, if any. */
  readonly previousScore: number | null;
  readonly bestScore: number;
  /** Set when this sitting cost the student a graduation they already held. */
  readonly graduationRevoked: boolean;
}

/**
 * Sitting a quiz.
 *
 * Retakes are unlimited and the latest sitting is the live result, even when
 * it is worse. A student already cleared for graduation who re-sits and drops
 * below the pass mark has that clearance revoked automatically — the
 * alternative would be a graduate whose live score does not qualify.
 */
export interface QuizService {
  eligibility(school: SchoolCode, student: StudentId, course: CourseCode): void;
  paper(school: SchoolCode, student: StudentId, course: CourseCode): readonly Question[];
  nextAttemptNumber(school: SchoolCode, student: StudentId, course: CourseCode): number;
  submit(
    school: SchoolCode,
    student: StudentId,
    course: CourseCode,
    answers: readonly Answer[],
  ): QuizOutcome;
}

export interface TemplateOutcome {
  readonly passMark: number;
  /** Students whose graduation this edit took away. */
  readonly revoked: readonly StudentId[];
  /** Advisory: bands no score can land in at this question count. */
  readonly unreachable: readonly string[];
}

/**
 * Editing a course's grading scale — owned by the teacher assigned to it.
 *
 * Grades are derived, so a saved scale re-grades the whole course instantly.
 * And raising the pass mark can strand students already cleared to graduate:
 * rather than leave a graduate below the bar, the save revokes exactly those
 * clearances and reports whose.
 */
export interface GradingService {
  updateTemplate(
    school: SchoolCode,
    teacher: TeacherId,
    course: CourseCode,
    bands: readonly Band[],
    passMark: number,
  ): TemplateOutcome;
  /** Open to anyone who can see the course; only its teacher may edit. */
  template(school: SchoolCode, course: CourseCode): GradingTemplate;
}

/**
 * Clearing a student to graduate.
 *
 * Scoring is automatic; graduation is a judgement the teacher makes — and one
 * the program checks, refusing below the pass mark with both numbers named.
 */
export interface MarkingService {
  markGraduated(
    school: SchoolCode,
    teacher: TeacherId,
    student: StudentId,
    course: CourseCode,
  ): number;
  revokeGraduation(
    school: SchoolCode,
    teacher: TeacherId,
    student: StudentId,
    course: CourseCode,
  ): void;
}

export interface CourseResult {
  readonly course: CourseCode;
  readonly title: string;
  readonly teacher: TeacherId | null;
  readonly attempts: number;
  /** The live score — the latest sitting, not the best. */
  readonly score: number | null;
  readonly best: number | null;
  readonly letter: string | null;
  readonly label: string | null;
  readonly passMark: number;
  readonly passed: boolean;
  readonly graduated: boolean;
}

export interface StudentReport {
  readonly student: StudentId;
  readonly name: string;
  readonly results: readonly CourseResult[];
  readonly graduated: boolean;
  /** One line per reason they have not graduated. Empty once they have. */
  readonly outstanding: readonly string[];
}

export interface RosterRow {
  readonly student: StudentId;
  readonly name: string;
  readonly result: CourseResult;
}

/**
 * Results, and who graduated.
 *
 * Nothing here is stored — every figure is computed at the moment it is asked
 * for, so a report can never disagree with the data behind it.
 */
export interface ReportingService {
  courseResult(school: SchoolCode, student: StudentId, course: CourseCode): CourseResult;
  studentReport(school: SchoolCode, student: StudentId): StudentReport;
  schoolRoll(school: SchoolCode): readonly StudentReport[];
  courseResults(school: SchoolCode, course: CourseCode): readonly RosterRow[];
}
