/** The prompts and list-builders every portal shares. */

import { isOpen } from '../../domain/course.js';
import type { CourseCode, StudentId, TeacherId } from '../../domain/ids.js';
import type { Contact } from '../../domain/people.js';
import * as validate from '../../domain/validation.js';
import type { School } from '../../store.js';
import * as render from '../render.js';
import type { Option, Term } from '../term.js';

/**
 * Collects a person's details. Used by all three registration routes so a
 * teacher and a student are asked for exactly the same things.
 */
export function askContact(term: Term): Contact {
  const name = term.askText('full name', validate.personName);
  const email = term.askText('email', validate.email);
  const phone = term.askText('phone', validate.phone);
  return { name, email, phone };
}

export const courseChoices = (school: School): Option<CourseCode>[] =>
  school.coursesSorted.map((c) => ({ label: render.courseLine(c), value: c.code }));

export const openCourseChoices = (school: School): Option<CourseCode>[] =>
  school.coursesSorted
    .filter(isOpen)
    .map((c) => ({ label: `${c.code.padEnd(9)} ${c.title}`, value: c.code }));

export const teacherChoices = (school: School): Option<TeacherId>[] =>
  school.teachersSorted.map((t) => ({
    label: `${t.id} ${t.contact.name.padEnd(24)} holds ${school.coursesOf(t.id).length} course(s)`,
    value: t.id,
  }));

export const studentChoices = (school: School): Option<StudentId>[] =>
  school.studentsSorted.map((s) => ({
    label: `${s.id} ${s.contact.name.padEnd(24)} ${
      s.enrolments.length === 0 ? 'no courses' : s.enrolments.join(', ')
    }`,
    value: s.id,
  }));

/** Students holding one course. */
export const rosterChoices = (school: School, course: CourseCode): Option<StudentId>[] =>
  school.roster(course).map((s) => {
    const score = school.liveScore(s.id, course);
    const state = score === null ? 'not sat' : `scored ${score}`;
    const mark = school.isGraduated(s.id, course) ? ' [graduated]' : '';
    return { label: `${s.id} ${s.contact.name.padEnd(24)} ${state}${mark}`, value: s.id };
  });

/** Prints a heading and returns the chosen menu index. */
export function menu(term: Term, title: string, options: readonly string[]): number {
  term.say(render.rule(title));
  options.forEach((option, i) => term.say(`  ${i + 1}) ${option}\n`));
  term.say('  0) back\n');
  return term.askChoice('choose', options.length);
}
