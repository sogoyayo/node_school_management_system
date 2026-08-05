/**
 * Field-shape rules.
 *
 * In the domain rather than the CLI so both layers apply the same definition
 * of "a name". The prompts use these to re-ask; the services use them to
 * refuse, which is what keeps a rule true even when reached by a path the
 * menus never offer.
 *
 * Each returns `null` when the value is acceptable, or a message explaining
 * what is wrong.
 */

export type Validator = (value: string) => string | null;

const between = (value: string, min: number, max: number): boolean =>
  value.length >= min && value.length <= max;

export const personName: Validator = (value) => {
  if (!between(value, 2, 50)) return 'name must be 2-50 characters';
  if (!/^[\p{L} \-'.]+$/u.test(value)) {
    return 'name may only contain letters, spaces, hyphens and apostrophes';
  }
  return null;
};

export const schoolName: Validator = (value) =>
  between(value, 3, 80) ? null : 'school name must be 3-80 characters';

export const address: Validator = (value) =>
  between(value, 5, 120) ? null : 'address must be 5-120 characters';
