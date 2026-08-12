/** The prompts and list-builders every portal shares. */

import { isOpen } from '../../domain/course.js';
import type { CourseCode } from '../../domain/ids.js';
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
