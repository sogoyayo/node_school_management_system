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
import { type Question } from './question.js';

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
