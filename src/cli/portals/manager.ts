/**
 * The manager's portal — the school's owner.
 *
 * Runs the school: courses, people, who teaches what, who takes what. One
 * thing it deliberately cannot do is edit a grading scale; that belongs to the
 * teacher assigned to the course, and the menu reflects it by offering only a
 * read-only view.
 */

import { QUESTIONS_PER_COURSE } from '../../domain/course.js';
import { courseCode, type SchoolCode } from '../../domain/ids.js';
import {
  fillInGap,
  label as kindLabel,
  multipleChoice,
  trueFalse,
  type Question,
} from '../../domain/question.js';
import * as validate from '../../domain/validation.js';
import type { Services } from '../../services/impl.js';
import * as render from '../render.js';
import type { Term } from '../term.js';
import {
  askContact,
  courseChoices,
  menu,
  openCourseChoices,
  studentChoices,
  teacherChoices,
} from './shared.js';

const OPTIONS = [
  'School profile',
  'Courses',
  'Teachers',
  'Students',
  'Assign a teacher to a course',
  'Unassign a teacher from a course',
  'Enrol a student in a course',
  'Drop a student from a course',
  'Create a course',
  'Results and graduation roll',
];

export function run(term: Term, services: Services, school: SchoolCode): void {
  for (;;) {
    term.say(`\n[manager @ ${services.store.school(school).name} / ${school}]\n`);

    switch (menu(term, 'Manager', OPTIONS)) {
      case 0:
        return;
      case 1:
        profile(term, services, school);
        break;
      case 2:
        courses(term, services, school);
        break;
      case 3:
        teachers(term, services, school);
        break;
      case 4:
        students(term, services, school);
        break;
      case 5:
        assign(term, services, school);
        break;
      case 6:
        unassign(term, services, school);
        break;
      case 7:
        enrol(term, services, school);
        break;
      case 8:
        drop(term, services, school);
        break;
      case 9:
        createCourse(term, services, school);
        break;
      case 10:
        roll(term, services, school);
        break;
      default:
        throw new Error('menu() bounds the choice');
    }
  }
}

function profile(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('School profile'));
  term.say(render.schoolProfile(services.store.school(school)));
}

function courses(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('Courses'));
  for (const course of services.store.school(school).coursesSorted) {
    term.say(`  ${render.courseLine(course)}\n`);
  }

  if (!term.askConfirm('inspect one? (y/n)')) return;
  const picked = term.pick('Which course?', courseChoices(services.store.school(school)));
  if (picked === null) return;

  const course = services.store.school(school).course(picked);
  term.say(render.rule(`${course.code} — ${course.title}`));
  term.say('\n  Grading scale (owned by the assigned teacher)\n');
  term.say(render.gradingTable(course.grading));
  term.say('\n  Questions\n');
  course.questions.forEach((question, i) => {
    term.say(`  ${String(i + 1).padStart(2)}. [${kindLabel(question.kind)}] ${question.prompt}\n`);
    term.say(`      answer: ${render.correctAnswer(question)}\n`);
  });
}

function teachers(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('Teachers'));
  for (const option of teacherChoices(services.store.school(school))) {
    term.say(`  ${option.label}\n`);
  }

  if (!term.askConfirm('add a teacher? (y/n)')) return;
  const contact = askContact(term);
  const id = term.report(() => services.registration.addTeacher(school, contact));
  if (id !== null) term.say(`  + registered as ${id}\n`);
}

function students(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('Students'));
  for (const option of studentChoices(services.store.school(school))) {
    term.say(`  ${option.label}\n`);
  }

  if (!term.askConfirm('add a student? (y/n)')) return;
  const contact = askContact(term);
  const id = term.report(() => services.registration.addStudent(school, contact));
  if (id !== null) term.say(`  + registered as ${id}\n`);
}

function assign(term: Term, services: Services, school: SchoolCode): void {
  const teacher = term.pick('Which teacher?', teacherChoices(services.store.school(school)));
  if (teacher === null) return;
  const course = term.pick('Which course?', courseChoices(services.store.school(school)));
  if (course === null) return;

  if (term.reportDone(() => services.assignment.assign(school, teacher, course))) {
    term.say(`  + ${teacher} now teaches ${course}\n`);
  }
}

function unassign(term: Term, services: Services, school: SchoolCode): void {
  const course = term.pick('Free which course?', courseChoices(services.store.school(school)));
  if (course === null) return;

  const was = term.report(() => services.assignment.unassign(school, course));
  if (was !== null) term.say(`  - ${was} no longer teaches ${course}\n`);
}

function enrol(term: Term, services: Services, school: SchoolCode): void {
  const student = term.pick('Which student?', studentChoices(services.store.school(school)));
  if (student === null) return;
  const course = term.pick(
    'Into which course?',
    openCourseChoices(services.store.school(school)),
  );
  if (course === null) return;

  if (term.reportDone(() => services.enrollment.enroll(school, student, course))) {
    term.say(`  + ${student} is enrolled in ${course}\n`);
  }
}

function drop(term: Term, services: Services, school: SchoolCode): void {
  const student = term.pick('Which student?', studentChoices(services.store.school(school)));
  if (student === null) return;

  const held = services.store
    .school(school)
    .student(student)
    .enrolments.map((code) => ({ label: String(code), value: code }));
  const course = term.pick('Drop which course?', held);
  if (course === null) return;

  term.say(`  ! dropping also erases their ${course} score and any graduation\n`);
  if (!term.askConfirm('proceed? (y/n)')) return;

  if (term.reportDone(() => services.enrollment.drop(school, student, course))) {
    term.say(`  - ${student} dropped ${course}\n`);
  }
}

function createCourse(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('Create a course'));
  const code = term.ask('course code', courseCode);
  const title = term.askText('title', validate.courseTitle);

  term.say(
    `\n  A course needs ${QUESTIONS_PER_COURSE} questions before anyone can enrol or sit it.\n`,
  );
  const questions = authorQuestions(term, QUESTIONS_PER_COURSE);

  const state = term.report(() =>
    services.school.createCourse(school, code, title, questions),
  );
  if (state !== null) term.say(`  + ${code} created (${state})\n`);
}

/** Walks the manager through authoring a question set. */
function authorQuestions(term: Term, count: number): Question[] {
  const kinds = [
    { label: 'multiple choice', value: 1 },
    { label: 'true / false', value: 2 },
    { label: 'fill in the gap', value: 3 },
  ];

  const questions: Question[] = [];
  while (questions.length < count) {
    term.say(`\n  Question ${questions.length + 1} of ${count}\n`);

    const kind = term.pick('Question type', kinds);
    if (kind === null) {
      term.say('  ! a type is required\n');
      continue;
    }
    const prompt = term.askText('question', validate.questionText);

    if (kind === 1) {
      const n = term.askInt('how many options', 2, 6);
      const options: string[] = [];
      for (let i = 1; i <= n; i++) options.push(term.askText(`option ${i}`, validate.answerText));
      const correct = term.askInt('correct option', 1, n);
      questions.push(multipleChoice(prompt, options, correct - 1));
    } else if (kind === 2) {
      questions.push(trueFalse(prompt, term.askConfirm('is it true? (y/n)')));
    } else {
      const n = term.askInt('how many accepted answers', 1, 4);
      const accepted: string[] = [];
      for (let i = 1; i <= n; i++) accepted.push(term.askText(`answer ${i}`, validate.answerText));
      questions.push(fillInGap(prompt, ...accepted));
    }
  }
  return questions;
}

function roll(term: Term, services: Services, school: SchoolCode): void {
  term.say(render.rule('Results and graduation roll'));
  const reports = services.reporting.schoolRoll(school);
  if (reports.length === 0) {
    term.say('  (no students yet)\n');
    return;
  }

  const graduated = reports.filter((r) => r.graduated).length;
  for (const report of reports) term.say(render.studentReport(report));
  term.say(`\n  ${graduated} of ${reports.length} students have graduated.\n`);

  term.say(render.rule('Grading scales'));
  for (const course of services.store.school(school).coursesSorted) {
    const owner = course.teacher ?? 'unassigned';
    const passMark = services.grading.template(school, course.code).passMark;
    term.say(
      `  ${course.code.padEnd(9)} pass mark ${String(passMark).padEnd(4)} scale owned by ${owner}\n`,
    );
  }
}

