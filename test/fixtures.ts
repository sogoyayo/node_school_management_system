/**
 * Builders shared by the whole suite.
 *
 * These go through {@link Services} and the {@link SchoolStore} interface,
 * never a concrete implementation — so the tests exercise the same seam the
 * CLI does. A test wanting a student who scored 70 makes them sit a real quiz
 * and answer seven questions correctly.
 */

import { courseCode, type CourseCode } from '../src/domain/ids.js';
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
