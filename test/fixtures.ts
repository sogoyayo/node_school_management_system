/**
 * Builders shared by the whole suite.
 *
 * These go through {@link Services} and the {@link SchoolStore} interface,
 * never a concrete implementation — so the tests exercise the same seam the
 * CLI does. A test wanting a student who scored 70 makes them sit a real quiz
 * and answer seven questions correctly.
 */

import {
  courseCode,
  type CourseCode,
  type SchoolCode,
  type StudentId,
  type TeacherId,
} from '../src/domain/ids.js';
import type { Contact } from '../src/domain/people.js';
import { makeServices, type Services } from '../src/services/impl.js';
import { Registry } from '../src/store.js';

export const code = (value: string): CourseCode => courseCode(value);

export const contact = (name: string): Contact => ({
  name,
  email: 'person@example.com',
  phone: '08031234567',
});

/** A service layer over a freshly seeded in-memory store. */
export const services = (seed = 2026): Services => makeServices(new Registry(seed));

export const newSchool = (svc: Services, name = 'Web3 Academy'): SchoolCode =>
  svc.school.create({ name, address: '12 Admiralty Way, Lekki', owner: contact('Ada Obi') })
    .code;

export function teacherFor(
  svc: Services,
  school: SchoolCode,
  course: string,
  name: string,
): TeacherId {
  const id = svc.registration.addTeacher(school, contact(name));
  svc.assignment.assign(school, id, code(course));
  return id;
}

export function studentIn(
  svc: Services,
  school: SchoolCode,
  name: string,
  courses: readonly string[],
): StudentId {
  const id = svc.registration.addStudent(school, contact(name));
  for (const course of courses) svc.enrollment.enroll(school, id, code(course));
  return id;
}
