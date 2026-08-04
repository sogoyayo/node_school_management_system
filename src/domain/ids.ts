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

interface Shape {
  readonly prefix: string;
  readonly width: number;
  readonly ceiling: number;
}

const SHAPES = {
  SchoolCode: { prefix: 'WEB3', width: 4, ceiling: 65_535 },
  ManagerId: { prefix: 'MGR', width: 3, ceiling: 2 ** 31 - 1 },
  TeacherId: { prefix: 'TCH', width: 3, ceiling: 2 ** 31 - 1 },
  StudentId: { prefix: 'STU', width: 3, ceiling: 2 ** 31 - 1 },
} as const satisfies Record<string, Shape>;

function render(shape: Shape, value: number): string {
  return `${shape.prefix}-${String(value).padStart(shape.width, '0')}`;
}

function parse(raw: string, shape: Shape): string {
  const text = raw.trim();
  if (text.length === 0) {
    throw new IdParseError('an ID is required');
  }

  const dash = text.indexOf('-');
  if (dash < 0 || text.slice(0, dash).toUpperCase() !== shape.prefix) {
    throw new IdParseError(`expected an ID starting with ${shape.prefix}-`);
  }

  const tail = text.slice(dash + 1);
  if (tail.length === 0 || !/^\d+$/.test(tail)) {
    throw new IdParseError('the part after the dash must be digits');
  }

  const value = Number(tail);
  if (!Number.isSafeInteger(value) || value > shape.ceiling) {
    throw new IdParseError(`that ${shape.prefix} number is too large`);
  }
  return render(shape, value);
}

/** The numeric part, for ordering. Lexical order breaks past the pad width. */
export function idNumber(id: string): number {
  return Number(id.slice(id.indexOf('-') + 1));
}

/** Orders IDs by their number rather than their text. */
export function byIdNumber(a: string, b: string): number {
  return idNumber(a) - idNumber(b);
}

export const schoolCode = (value: number): SchoolCode =>
  render(SHAPES.SchoolCode, value) as SchoolCode;
export const managerId = (value: number): ManagerId =>
  render(SHAPES.ManagerId, value) as ManagerId;
export const teacherId = (value: number): TeacherId =>
  render(SHAPES.TeacherId, value) as TeacherId;
export const studentId = (value: number): StudentId =>
  render(SHAPES.StudentId, value) as StudentId;

export const parseSchoolCode = (raw: string): SchoolCode =>
  parse(raw, SHAPES.SchoolCode) as SchoolCode;
export const parseManagerId = (raw: string): ManagerId =>
  parse(raw, SHAPES.ManagerId) as ManagerId;
export const parseTeacherId = (raw: string): TeacherId =>
  parse(raw, SHAPES.TeacherId) as TeacherId;
export const parseStudentId = (raw: string): StudentId =>
  parse(raw, SHAPES.StudentId) as StudentId;

export const COURSE_CODE_MIN_LENGTH = 2;
export const COURSE_CODE_MAX_LENGTH = 12;

/**
 * A course's short code, e.g. `RUST`.
 *
 * Scoped to its school: `RUST` at one school is a different course from `RUST`
 * at another. Normalised to uppercase here, so an unnormalised value cannot
 * exist.
 */
export function courseCode(raw: string): CourseCode {
  const trimmed = raw.trim();
  const ok =
    trimmed.length >= COURSE_CODE_MIN_LENGTH &&
    trimmed.length <= COURSE_CODE_MAX_LENGTH &&
    /^[A-Za-z0-9]+$/.test(trimmed);

  if (!ok) {
    throw new IdParseError(
      `"${trimmed}" is not a valid course code (2-12 letters or digits)`,
    );
  }
  return trimmed.toUpperCase() as CourseCode;
}
