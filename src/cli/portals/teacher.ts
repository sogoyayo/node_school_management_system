/**
 * The teacher's portal.
 *
 * Everything here is scoped to the courses this teacher actually holds. The
 * menus only ever list those — and the services check again anyway, so the
 * rule survives even if a menu were wrong.
 */

import { POINTS_PER_QUESTION } from '../../domain/course.js';
import { band, type Band } from '../../domain/grade.js';
import type { CourseCode, SchoolCode, TeacherId } from '../../domain/ids.js';
import * as validate from '../../domain/validation.js';
import type { Services } from '../../services/impl.js';
import * as render from '../render.js';
import type { Option, Term } from '../term.js';
import { menu, rosterChoices } from './shared.js';

const OPTIONS = [
  'My courses',
  'Roster and results',
  'Edit a grading scale',
  'Mark a student as graduated',
  'Revoke a graduation',
];

export function run(
  term: Term,
  services: Services,
  school: SchoolCode,
  teacher: TeacherId,
): void {
  term.say(`\nWelcome back, ${services.store.school(school).teacher(teacher).contact.name}.\n`);

  for (;;) {
    const held = myCourses(services, school, teacher).length;
    term.say(`\n[${teacher} @ ${school}] holding ${held} course(s)\n`);

    switch (menu(term, 'Teacher', OPTIONS)) {
      case 0:
        return;
      case 1:
        listCourses(term, services, school, teacher);
        break;
      case 2:
        roster(term, services, school, teacher);
        break;
      case 3:
        editScale(term, services, school, teacher);
        break;
      case 4:
        graduate(term, services, school, teacher);
        break;
      case 5:
        revoke(term, services, school, teacher);
        break;
      default:
        throw new Error('menu() bounds the choice');
    }
  }
}

/** The only courses this portal will ever offer. */
const myCourses = (
  services: Services,
  school: SchoolCode,
  teacher: TeacherId,
): Option<CourseCode>[] =>
  services.store
    .school(school)
    .coursesOf(teacher)
    .map((c) => ({ label: `${c.code.padEnd(9)} ${c.title}`, value: c.code }));

function listCourses(term: Term, services: Services, school: SchoolCode, id: TeacherId): void {
  term.say(render.rule('My courses'));
  const held = services.store.school(school).coursesOf(id);
  if (held.length === 0) {
    term.say('  (the manager has not assigned you a course yet)\n');
    return;
  }
  for (const course of held) {
    term.say(`  ${render.courseLine(course)}\n`);
    term.say(render.gradingTable(course.grading));
  }
}

function roster(term: Term, services: Services, school: SchoolCode, id: TeacherId): void {
  const course = term.pick('Which of your courses?', myCourses(services, school, id));
  if (course === null) return;

  term.say(render.rule(`${course} roster`));
  const rows = services.reporting.courseResults(school, course);
  if (rows.length === 0) {
    term.say('  (nobody is enrolled yet)\n');
    return;
  }
  for (const row of rows) {
    term.say(`  ${row.student.padEnd(9)} ${row.name.padEnd(24)}\n`);
    term.say(`${render.resultLine(row.result)}\n`);
  }
}

function editScale(term: Term, services: Services, school: SchoolCode, id: TeacherId): void {
  const course = term.pick('Rescale which of your courses?', myCourses(services, school, id));
  if (course === null) return;

  term.say(render.rule(`${course} grading scale`));
  term.say('  Current:\n');
  term.say(render.gradingTable(services.grading.template(school, course)));
  term.say(
    '\n  Bands must cover 0-100 with no gaps or overlaps, and the pass mark\n' +
      "  must sit on a band's lower edge.\n",
  );

  const count = term.askInt('how many bands', 2, 8);
  const bands: Band[] = [];
  for (let i = 1; i <= count; i++) {
    term.say(`\n  Band ${i} of ${count}\n`);
    const letter = term.askText('letter', (value) =>
      value.length === 1 && /\p{L}/u.test(value) ? null : 'a single letter',
    );
    const label = term.askText('label', validate.gradeLabel);
    const low = term.askInt('lowest score', 0, 100);
    const high = term.askInt('highest score', 0, 100);
    bands.push(band(letter, label, low, high));
  }

  const passMark = term.askInt('pass mark', 0, 1000);

  const outcome = term.report(() =>
    services.grading.updateTemplate(school, id, course, bands, passMark),
  );
  if (outcome === null) {
    term.say('  (the existing scale is unchanged)\n');
    return;
  }

  term.say(`\n  + ${course} rescaled; pass mark is now ${outcome.passMark}\n`);
  term.say(render.gradingTable(services.grading.template(school, course)));

  if (outcome.unreachable.length > 0) {
    term.say(
      `  ! warning: with ${POINTS_PER_QUESTION}-point questions, no score can ` +
        `land in band(s) ${outcome.unreachable.join(', ')}\n`,
    );
  }
  if (outcome.revoked.length === 0) {
    term.say('  no graduations were affected.\n');
  } else {
    term.say(
      `  ! ${outcome.revoked.length} graduation(s) revoked — now below the pass mark:\n`,
    );
    for (const student of outcome.revoked) {
      term.say(`    - ${student} ${services.store.school(school).student(student).contact.name}\n`);
    }
  }
}

function graduate(term: Term, services: Services, school: SchoolCode, id: TeacherId): void {
  const course = term.pick('Which of your courses?', myCourses(services, school, id));
  if (course === null) return;
  const student = term.pick(
    'Graduate which student?',
    rosterChoices(services.store.school(school), course),
  );
  if (student === null) return;

  const score = term.report(() =>
    services.marking.markGraduated(school, id, student, course),
  );
  if (score === null) return;

  term.say(`  + ${student} graduated ${course} with ${score}\n`);
  const report = services.reporting.studentReport(school, student);
  if (report.graduated) {
    term.say('  ** they have now graduated from the school **\n');
  } else {
    term.say('  still outstanding elsewhere:\n');
    for (const reason of report.outstanding) term.say(`    - ${reason}\n`);
  }
}

function revoke(term: Term, services: Services, school: SchoolCode, id: TeacherId): void {
  const course = term.pick('Which of your courses?', myCourses(services, school, id));
  if (course === null) return;
  const student = term.pick(
    'Revoke whose graduation?',
    rosterChoices(services.store.school(school), course),
  );
  if (student === null) return;

  if (term.reportDone(() => services.marking.revokeGraduation(school, id, student, course))) {
    term.say(`  - ${student}'s ${course} graduation was revoked\n`);
  }
}
