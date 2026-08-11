/**
 * The terminal handle every portal is given.
 *
 * Bundles the reader and writer so portals take one object instead of
 * threading two around, while staying general enough to drive the whole
 * interactive surface from a string in a test.
 */

export interface Option<T> {
  readonly label: string;
  readonly value: T;
}
