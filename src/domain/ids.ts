/**
 * Typed identifiers.
 *
 * TypeScript has no nominal types, so these are *branded* strings: the runtime
 * value is exactly the rendered form (`"TCH-001"`), and the brand exists only
 * at compile time to stop a `StudentId` being passed where a `TeacherId`
 * belongs.
 *
 * Branding a string rather than wrapping one in an object is the decision that
 * makes the rest of the program work. A `Map` keyed by an object compares by
 * reference, so two structurally identical IDs would be different keys — and
 * these are map keys on nearly every lookup. Branded primitives compare by
 * value, for free.
 */

declare const brand: unique symbol;

/** A primitive tagged with a compile-time-only marker. */
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type SchoolCode = Brand<string, 'SchoolCode'>;

export type ManagerId = Brand<string, 'ManagerId'>;

export type TeacherId = Brand<string, 'TeacherId'>;

export type StudentId = Brand<string, 'StudentId'>;

export type CourseCode = Brand<string, 'CourseCode'>;

/** A string that does not name a valid identifier. */
export class IdParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdParseError';
  }
}
