/**
 * The top-level gate: create a school, or enter as one of the three roles.
 *
 * Lives here rather than in `main` so the whole interactive flow can be driven
 * from a test with canned input.
 *
 * Takes a {@link Services} rather than a store, so nothing here names a
 * concrete service implementation.
 */

import {
  parseManagerId,
  parseSchoolCode,
  parseStudentId,
  parseTeacherId,
  type SchoolCode,
  type StudentId,
  type TeacherId,
} from './domain/ids.js';
import type { Contact } from './domain/people.js';
import * as validate from './domain/validation.js';
import * as render from './cli/render.js';
import { askContact, menu } from './cli/portals/shared.js';
import * as managerPortal from './cli/portals/manager.js';
import * as studentPortal from './cli/portals/student.js';
import * as teacherPortal from './cli/portals/teacher.js';
import type { Term } from './cli/term.js';
import type { Services } from './services/impl.js';

const GATE = ['Create a school', 'Manager login', 'Teacher portal', 'Student portal'];

/** The top-level loop: pick a school to create, or a role to enter as. */
export function gate(term: Term, services: Services): void {
  term.say(render.BANNER);

  for (;;) {
    term.say(`\n  Schools registered: ${services.store.count}\n`);
    for (const found of services.store.schools()) {
      term.say(`    ${found.code} ${found.name}\n`);
    }

    switch (menu(term, 'Main menu', GATE)) {
      case 0:
        term.say('\nGoodbye.\n');
        return;
      case 1:
        createSchool(term, services);
        break;
      case 2:
        managerLogin(term, services);
        break;
      case 3:
        teacherLogin(term, services);
        break;
      case 4:
        studentLogin(term, services);
        break;
      default:
        throw new Error('menu() bounds the choice');
    }
  }
}

function createSchool(term: Term, services: Services): void {
  term.say(render.rule('Create a school'));
  term.say('  You will be its manager.\n\n');

  const owner = askContact(term);
  const name = term.askText('school name', validate.schoolName);
  const address = term.askText('school address', validate.address);

  const made = term.report(() => services.school.create({ name, address, owner }));
  if (made === null) return;

  term.say(`\n  + ${services.store.school(made.code).name} created.\n`);
  term.say(`    Code:    ${made.code}   (share with staff and students)\n`);
  term.say(`    You are: ${made.manager}\n`);
  term.say(`    ${made.seededCourses} courses seeded, 10 questions each.\n`);

  managerPortal.run(term, services, made.code);
}

function managerLogin(term: Term, services: Services): void {
  const id = term.ask('manager ID', parseManagerId);
  const school = term.report(() => services.store.schoolOfManager(id));
  if (school !== null) managerPortal.run(term, services, school);
}

/** `TCH-001`, or `r` to join a school with its code. */
function teacherLogin(term: Term, services: Services): void {
  const typed = term.askText('teacher ID or \'r\'', (value) =>
    idOrRegister(value, parseTeacherId, 'TCH-001'),
  );

  let id: TeacherId;
  if (typed.toLowerCase() === 'r') {
    const joined = register(term, services, (code, contact) =>
      services.registration.addTeacher(code, contact),
    );
    if (joined === null) return;
    id = joined;
  } else {
    id = parseTeacherId(typed);
  }

  const school = term.report(() => services.store.schoolOfTeacher(id));
  if (school !== null) teacherPortal.run(term, services, school, id);
}

function studentLogin(term: Term, services: Services): void {
  const typed = term.askText('student ID or \'r\'', (value) =>
    idOrRegister(value, parseStudentId, 'STU-001'),
  );

  let id: StudentId;
  if (typed.toLowerCase() === 'r') {
    const joined = register(term, services, (code, contact) =>
      services.registration.addStudent(code, contact),
    );
    if (joined === null) return;
    id = joined;
  } else {
    id = parseStudentId(typed);
  }

  const school = term.report(() => services.store.schoolOfStudent(id));
  if (school !== null) studentPortal.run(term, services, school, id);
}

function idOrRegister(
  value: string,
  parse: (raw: string) => unknown,
  example: string,
): string | null {
  if (value.toLowerCase() === 'r') return null;
  try {
    parse(value);
    return null;
  } catch {
    return `an ID like ${example}, or 'r' to register`;
  }
}

/** Shared by both self-registration routes. */
function register<T>(
  term: Term,
  services: Services,
  join: (school: SchoolCode, contact: Contact) => T,
): T | null {
  const code = term.ask('school code', parseSchoolCode);
  if (term.report(() => services.registration.verifySchoolCode(code)) === null) return null;
  const contact = askContact(term);

  const id = term.report(() => join(code, contact));
  if (id === null) return null;
  term.say(`\n  + registered at ${code} as ${id}. Use that ID to log in.\n`);
  return id;
}
