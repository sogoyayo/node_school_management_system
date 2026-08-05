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

/**
 * Deliberately shallow: enough structure to catch a typo, not an attempt to
 * implement RFC 5322.
 */
export const email: Validator = (value) => {
  const bad = 'email must look like name@example.com';
  const parts = value.split('@');
  if (parts.length !== 2) return bad;

  const [local, domain] = parts as [string, string];
  if (local.length === 0 || domain.length === 0) return bad;

  const dot = domain.lastIndexOf('.');
  if (dot <= 0 || domain.length - dot - 1 < 2) return bad;
  return null;
};

export const phone: Validator = (value) => {
  if (!/^[\d+\-() ]*$/.test(value)) {
    return 'phone may only contain digits and + - ( ) spaces';
  }
  const digits = (value.match(/\d/g) ?? []).length;
  return digits >= 7 && digits <= 15 ? null : 'phone must contain 7-15 digits';
};

export const questionText: Validator = (value) =>
  between(value, 5, 200) ? null : 'question text must be 5-200 characters';

export const answerText: Validator = (value) =>
  between(value, 1, 100) ? null : 'answer must be 1-100 characters';

export const courseTitle: Validator = (value) =>
  between(value, 3, 60) ? null : 'course title must be 3-60 characters';

export const gradeLabel: Validator = (value) =>
  between(value, 1, 30) ? null : 'grade label must be 1-30 characters';
