/**
 * Turning domain values into text.
 *
 * Every function here returns a string and does no I/O, so the layout can be
 * checked in one place instead of being scattered through the portals.
 */

import { isOpen, type Course } from '../domain/course.js';
import type { GradingTemplate } from '../domain/grade.js';
import {
  isCorrect,
  unreachable,
  type Answer,
  type Question,
} from '../domain/question.js';
import type { School } from '../store.js';
import type { CourseResult, QuizOutcome, StudentReport } from '../services/types.js';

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

/**
 * The right answer, shaped for whichever kind of question it belongs to.
 *
 * For staff eyes only: the manager's course inspection, and nothing a student
 * can reach.
 */
export function correctAnswer(question: Question): string {
  const { kind } = question;
  switch (kind.type) {
    case 'multipleChoice': {
      // Numbered, so it matches what the student was looking at.
      const option = kind.options[kind.correct];
      return option === undefined ? '(none)' : `${kind.correct + 1}) ${option}`;
    }
    case 'trueFalse':
      return String(kind.correct);
    case 'fillInGap': {
      const [first, ...rest] = kind.accepted;
      if (first === undefined) return '(none)';
      return rest.length === 0 ? first : `${first}   (also accepted: ${rest.join(', ')})`;
    }
    default:
      return unreachable(kind);
  }
}

/**
 * Closing advice after a paper is marked.
 *
 * Three tiers, keyed off the course's *own* scale rather than any hardcoded
 * number, so a teacher who moves the pass mark moves this message with it.
 *
 * Every tier that mentions retaking also states that the latest attempt
 * replaces the last. For somebody who just scored well that is a warning, not
 * a footnote — a worse retake really does become their standing score.
 */
export function retakeAdvice(outcome: QuizOutcome, topLetter: string | null): string {
  if (!outcome.passed) {
    return (
      `\n  You scored ${outcome.score}, below the pass mark of ${outcome.passMark}.\n` +
      '  Don\'t stop here — you can retake this quiz as many times as you need,\n' +
      '  and a better attempt replaces this one. Have another go.\n'
    );
  }
  if (topLetter !== null && topLetter === outcome.letter) {
    return (
      `\n  Outstanding — ${outcome.score} is the highest grade on this course ` +
      `(${outcome.letter}, ${outcome.label}).\n` +
      '  You can retake it, but there is nothing left to gain, and the latest\n' +
      '  attempt always replaces the last.\n'
    );
  }
  return (
    `\n  You passed with ${outcome.score} (${outcome.letter}, ${outcome.label}), ` +
    `above the pass mark of ${outcome.passMark}.\n` +
    '  Think you can do better? You are welcome to retake it.\n' +
    '  Just note the latest attempt always replaces the last — even a lower one.\n'
  );
}

export const schoolProfile = (school: School): string =>
  `  code      ${school.code}\n` +
  `  name      ${school.name}\n` +
  `  address   ${school.address}\n` +
  `  manager   ${school.manager.contact.name} (${school.manager.id})\n` +
  `  courses   ${school.courseCount}   teachers ${school.teacherCount}   ` +
  `students ${school.studentCount}\n`;

export function gradingTable(template: GradingTemplate): string {
  const rows = template.bands
    .map(
      (b) =>
        `  ${b.letter}  ${String(b.min).padStart(3)}-${String(b.max).padEnd(3)}  ${b.label}\n`,
    )
    .join('');
  return `${rows}  pass mark: ${template.passMark}\n`;
}

export function resultLine(result: CourseResult): string {
  const score =
    result.score !== null && result.letter !== null
      ? `${String(result.score).padStart(3)} (${result.letter})`
      : '  - (-)';

  let standing: string;
  if (result.graduated) standing = 'GRADUATED';
  else if (result.score === null) standing = 'not sat';
  else if (result.passed) standing = 'passed, awaiting clearance';
  else standing = 'failed';

  return (
    `  ${result.course.padEnd(9)} ${score.padEnd(10)} ` +
    `attempts ${String(result.attempts).padEnd(3)} ` +
    `pass ${String(result.passMark).padEnd(4)} ${standing}`
  );
}

export function studentReport(report: StudentReport): string {
  let out = `\n  ${report.name} (${report.student})\n`;
  for (const result of report.results) out += `${resultLine(result)}\n`;

  if (report.graduated) {
    out += '\n  ** GRADUATED from this school **\n';
  } else {
    out += '\n  Not yet graduated:\n';
    for (const reason of report.outstanding) out += `    - ${reason}\n`;
  }
  return out;
}
