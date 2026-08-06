/**
 * Courses.
 *
 * The unit everything else hangs off: a teacher is assigned to one, a student
 * enrols in one, a quiz belongs to one, and a grading scale lives on one.
 *
 * A nullable `teacher` is the whole of the exclusivity rule — a single field
 * cannot hold two teachers, so the invariant is carried by the shape of the
 * data rather than by a check somebody might forget.
 */

import { defaultScale, type GradingTemplate } from './grade.js';
import type { CourseCode, TeacherId } from './ids.js';
import { isCorrect, type Answer, type Question } from './question.js';

/** A full question set. Courses below this are drafts. */
export const QUESTIONS_PER_COURSE = 10;

/** Score granularity, and the step used when warning about unreachable bands. */
export const POINTS_PER_QUESTION = 100 / QUESTIONS_PER_COURSE;

export type CourseState = 'draft' | 'open';

export interface Course {
  readonly code: CourseCode;
  title: string;
  questions: readonly Question[];
  teacher: TeacherId | null;
  grading: GradingTemplate;
}

export const makeCourse = (
  code: CourseCode,
  title: string,
  questions: readonly Question[],
): Course => ({ code, title, questions, teacher: null, grading: defaultScale() });

/**
 * Derived from the question count rather than stored, so it cannot disagree
 * with the questions actually present.
 */
export const state = (course: Course): CourseState =>
  course.questions.length >= QUESTIONS_PER_COURSE ? 'open' : 'draft';

export const isOpen = (course: Course): boolean => state(course) === 'open';

/**
 * Marks a full set of answers, as a percentage.
 *
 * Expressed as a percentage rather than `correct * 10` so that a course with a
 * different question count still yields a score the bands can interpret.
 * Unanswered questions count as wrong; surplus answers are ignored.
 */
export function score(course: Course, answers: readonly Answer[]): number {
  const total = course.questions.length;
  if (total === 0) return 0;

  let correct = 0;
  const checked = Math.min(total, answers.length);
  for (let i = 0; i < checked; i++) {
    if (isCorrect(course.questions[i] as Question, answers[i] as Answer)) correct++;
  }
  return Math.floor((correct * 100) / total);
}
