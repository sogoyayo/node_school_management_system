/** The student's portal — enrolling, sitting quizzes, and checking standing. */

import { topLetter } from '../../domain/grade.js';
import type { CourseCode, SchoolCode, StudentId } from '../../domain/ids.js';
import { MAX_ENROLMENTS } from '../../domain/people.js';
import {
  isCorrect,
  label as kindLabel,
  unreachable,
  type Answer,
} from '../../domain/question.js';
import * as validate from '../../domain/validation.js';
import type { Services } from '../../services/impl.js';
import * as render from '../render.js';
import type { Option, Term } from '../term.js';
import { menu, openCourseChoices } from './shared.js';

const OPTIONS = [
  'My profile',
  'Enrol in a course',
  'Take or retake a quiz',
  'My results',
  'Graduation status',
];

export function run(
  term: Term,
  services: Services,
  school: SchoolCode,
  student: StudentId,
): void {
  term.say(`\nWelcome back, ${services.store.school(school).student(student).contact.name}.\n`);

  for (;;) {
    const held = enrolled(services, school, student).length;
    term.say(`\n[${student} @ ${school}] ${held} of ${MAX_ENROLMENTS} course(s)\n`);

    switch (menu(term, 'Student', OPTIONS)) {
      case 0:
        return;
      case 1:
        profile(term, services, school, student);
        break;
      case 2:
        enrol(term, services, school, student);
        break;
      case 3:
        sitQuiz(term, services, school, student);
        break;
      case 4:
        results(term, services, school, student);
        break;
      case 5:
        status(term, services, school, student);
        break;
      default:
        throw new Error('menu() bounds the choice');
    }
  }
}

function enrolled(
  services: Services,
  school: SchoolCode,
  student: StudentId,
): Option<CourseCode>[] {
  const found = services.store.school(school);
  return found.student(student).enrolments.map((code) => ({
    label: `${code.padEnd(9)} ${found.course(code).title}`,
    value: code,
  }));
}

function profile(term: Term, services: Services, school: SchoolCode, id: StudentId): void {
  const found = services.store.school(school);
  const me = found.student(id);

  term.say(render.rule('My profile'));
  term.say(`  id       ${id}\n`);
  term.say(`  name     ${me.contact.name}\n`);
  term.say(`  email    ${me.contact.email}\n`);
  term.say(`  phone    ${me.contact.phone}\n`);
  term.say(`  school   ${found.name} (${school})\n`);

  term.say(`\n  Enrolled in ${me.enrolments.length} of ${MAX_ENROLMENTS}:\n`);
  for (const code of me.enrolments) {
    const course = found.course(code);
    const teacher = course.teacher ?? 'no teacher yet';
    term.say(`    ${course.code.padEnd(9)} ${course.title.padEnd(28)} ${teacher}\n`);
  }
}

function enrol(term: Term, services: Services, school: SchoolCode, id: StudentId): void {
  const course = term.pick(
    'Enrol in which course?',
    openCourseChoices(services.store.school(school)),
  );
  if (course === null) return;

  if (term.reportDone(() => services.enrollment.enroll(school, id, course))) {
    term.say(`  + enrolled in ${course}\n`);
  }
}

function sitQuiz(term: Term, services: Services, school: SchoolCode, id: StudentId): void {
  const course = term.pick('Sit which quiz?', enrolled(services, school, id));
  if (course === null) return;
  if (!term.reportDone(() => services.quiz.eligibility(school, id, course))) return;

  const attempt = services.quiz.nextAttemptNumber(school, id, course);
  if (attempt > 1) {
    const previous = services.store.school(school).liveScore(id, course);
    term.say(`\n  This is attempt ${attempt}. `);
    term.say(
      previous === null ? '\n' : `Your current score is ${previous}; a retake replaces it.\n`,
    );
    if (!term.askConfirm('continue? (y/n)')) return;
  }

  const answers = askPaper(term, services, school, id, course, attempt);
  const outcome = term.report(() => services.quiz.submit(school, id, course, answers));
  if (outcome === null) return;

  term.say(render.rule('Finished'));
  term.say(
    `  Score ${outcome.score}/100   Grade ${outcome.letter} (${outcome.label})   ` +
      `Pass mark ${outcome.passMark} -> ${outcome.passed ? 'PASSED' : 'FAILED'}\n`,
  );
  if (outcome.previousScore !== null) {
    term.say(`  Previous attempt: ${outcome.previousScore}. This attempt now stands.\n`);
    if (outcome.bestScore > outcome.score) {
      term.say(
        `  (your best was ${outcome.bestScore} — the latest sitting is what counts)\n`,
      );
    }
  }
  if (outcome.graduationRevoked) {
    term.say(
      `  ! this score is below the pass mark, so your graduation in ${course} was revoked\n`,
    );
  } else if (outcome.passed) {
    term.say('  Awaiting graduation clearance from your teacher.\n');
  }

  // Keyed off this course's own scale, so it follows the teacher's pass mark.
  term.say(render.retakeAdvice(outcome, topLetter(services.grading.template(school, course))));
}

/** Puts the paper in front of the student and collects one answer per question. */
function askPaper(
  term: Term,
  services: Services,
  school: SchoolCode,
  student: StudentId,
  course: CourseCode,
  attempt: number,
): Answer[] {
  const questions = services.quiz.paper(school, student, course);
  const total = questions.length;
  const answers: Answer[] = [];
  let right = 0;

  questions.forEach((question, i) => {
    term.say(
      `\n${course} — Question ${i + 1} of ${total}   ` +
        `[${kindLabel(question.kind)}]   attempt ${attempt}\n`,
    );
    term.say(`${question.prompt}\n`);

    let answer: Answer;
    const { kind } = question;
    switch (kind.type) {
      case 'multipleChoice': {
        kind.options.forEach((option, n) => term.say(`  ${n + 1}) ${option}\n`));
        answer = { type: 'choice', index: term.askInt('answer', 1, kind.options.length) - 1 };
        break;
      }
      case 'trueFalse':
        answer = { type: 'bool', value: term.askConfirm('true? (y/n)') };
        break;
      case 'fillInGap':
        answer = { type: 'text', value: term.askText('answer', validate.answerText) };
        break;
      default:
        return unreachable(kind);
    }

    term.say(`${render.verdict(question, answer)}\n`);
    if (isCorrect(question, answer)) right++;
    answers.push(answer);
    return undefined;
  });

  term.say(`\n  ${right} of ${total} correct. Marking...\n`);
  return answers;
}

function results(term: Term, services: Services, school: SchoolCode, id: StudentId): void {
  term.say(render.rule('My results'));
  const report = services.reporting.studentReport(school, id);
  if (report.results.length === 0) {
    term.say('  (you are not enrolled in anything yet)\n');
    return;
  }

  for (const result of report.results) {
    term.say(`${render.resultLine(result)}\n`);
    const log = services.store.school(school).attempts(id, result.course);
    for (const attempt of log?.all ?? []) {
      term.say(`        attempt ${attempt.number} — ${attempt.score}\n`);
    }
  }
}

function status(term: Term, services: Services, school: SchoolCode, id: StudentId): void {
  term.say(render.rule('Graduation status'));
  term.say(render.studentReport(services.reporting.studentReport(school, id)));
}
