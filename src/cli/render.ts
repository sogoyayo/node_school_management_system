/**
 * Turning domain values into text.
 *
 * Every function here returns a string and does no I/O, so the layout can be
 * checked in one place instead of being scattered through the portals.
 */

import { isOpen, type Course } from '../domain/course.js';
import { isCorrect, type Answer, type Question } from '../domain/question.js';

export const BANNER = `+--------------------------------------------+
|      NODE SCHOOL MANAGEMENT SYSTEM         |
+--------------------------------------------+
`;

export const TICK = '✅';

export const CROSS = '❌';

export const rule = (title: string): string =>
  `\n-- ${title} ${'-'.repeat(Math.max(0, 44 - title.length))}\n`;

export function courseLine(course: Course): string {
  const teacher = course.teacher ?? 'unassigned';
  const state = isOpen(course)
    ? `${course.questions.length} questions`
    : `draft, ${course.questions.length}/10 questions`;
  return `${course.code.padEnd(9)} ${course.title.padEnd(28)} ${state.padEnd(20)} ${teacher}`;
}

/**
 * Immediate feedback for one answered question.
 *
 * Correctness comes from {@link isCorrect} — the very same function the marker
 * uses when the paper is submitted. There is no second opinion to drift out of
 * step with the mark the student is eventually given.
 *
 * The right answer is deliberately **not** shown. Retakes are unlimited, so
 * revealing it mid-paper would turn a second attempt into transcription rather
 * than learning. Staff see the full key through {@link correctAnswer}.
 */
export const verdict = (question: Question, answer: Answer): string =>
  isCorrect(question, answer) ? `  ${TICK} Correct answer.` : `  ${CROSS} Incorrect answer.`;
