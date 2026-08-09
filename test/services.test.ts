import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { QUESTIONS_PER_COURSE } from '../src/domain/course.js';
import { managerId, schoolCode, teacherId } from '../src/domain/ids.js';
import { trueFalse, type Question } from '../src/domain/question.js';
import { DuplicateCourse, SchoolNotFound, ValidationError } from '../src/errors.js';
import { code, contact, newSchool, services, teacherFor } from './fixtures.js';

const paper = (n = QUESTIONS_PER_COURSE): Question[] =>
  Array.from({ length: n }, (_, i) => trueFalse(`statement ${i}`, true));

describe('Creating a school', () => {
  it('returns a code, a manager and the seeded course count', () => {
    const svc = services();
    const made = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });

    assert.match(made.code, /^WEB3-\d{4}$/);
    assert.equal(made.manager, managerId(1));
    assert.equal(made.seededCourses, 5);
    assert.equal(svc.store.school(made.code).courseCount, 5);
  });

  it('installs the owner as the school’s one manager', () => {
    const svc = services();
    const made = svc.school.create({
      name: 'Web3 Academy',
      address: '12 Admiralty Way, Lekki',
      owner: contact('Ada Obi'),
    });

    const school = svc.store.school(made.code);
    assert.equal(school.manager.id, made.manager);
    assert.equal(school.manager.contact.name, 'Ada Obi');
    assert.equal(svc.store.schoolOfManager(made.manager), made.code);
  });

  it('trims the name and address it stores', () => {
    const svc = services();
    const made = svc.school.create({
      name: '  Web3 Academy  ',
      address: '  12 Admiralty Way, Lekki  ',
      owner: contact('Ada Obi'),
    });
    assert.equal(svc.store.school(made.code).name, 'Web3 Academy');
    assert.equal(svc.store.school(made.code).address, '12 Admiralty Way, Lekki');
  });

  const badRequests: [string, { name: string; address: string; owner: ReturnType<typeof contact> }][] = [
    ['a two-letter name', { name: 'Ac', address: '12 Admiralty Way', owner: contact('Ada Obi') }],
    ['a four-letter address', { name: 'Web3 Academy', address: 'Lekk', owner: contact('Ada Obi') }],
    ['a one-letter owner', { name: 'Web3 Academy', address: '12 Admiralty Way', owner: contact('A') }],
    [
      'a malformed owner email',
      {
        name: 'Web3 Academy',
        address: '12 Admiralty Way',
        owner: { name: 'Ada Obi', email: 'ada', phone: '08031234567' },
      },
    ],
    [
      'a too-short owner phone',
      {
        name: 'Web3 Academy',
        address: '12 Admiralty Way',
        owner: { name: 'Ada Obi', email: 'ada@web3.ng', phone: '123' },
      },
    ],
  ];

  for (const [why, request] of badRequests) {
    it(`refuses ${why}`, () => {
      const svc = services();
      assert.throws(() => svc.school.create(request), ValidationError);
      assert.equal(svc.store.isEmpty, true, 'nothing is stored when creation is refused');
    });
  }

  it('keeps two schools entirely independent', () => {
    const svc = services();
    const a = newSchool(svc, 'Web3 Academy');
    const b = newSchool(svc, 'Lagos Tech');

    assert.notEqual(a, b);
    assert.equal(svc.store.count, 2);

    teacherFor(svc, a, 'RUST', 'Bola Ade');
    assert.equal(svc.store.school(a).course(code('RUST')).teacher, teacherId(1));
    assert.equal(
      svc.store.school(b).course(code('RUST')).teacher,
      null,
      'RUST at one school is a different course from RUST at another',
    );
  });
});

describe('Authoring a course', () => {
  it('lands as a draft until it has a full question set', () => {
    const svc = services();
    const school = newSchool(svc);

    assert.equal(svc.school.createCourse(school, code('COBOL'), 'COBOL Basics', paper(3)), 'draft');
    assert.equal(svc.school.createCourse(school, code('GO'), 'Go Basics', paper()), 'open');
    assert.equal(svc.store.school(school).courseCount, 7);
  });

  it('refuses a code the school already uses', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.throws(
      () => svc.school.createCourse(school, code('RUST'), 'Rust Again', paper()),
      DuplicateCourse,
    );
  });

  it('refuses a title too short to mean anything', () => {
    const svc = services();
    const school = newSchool(svc);
    assert.throws(
      () => svc.school.createCourse(school, code('COBOL'), 'Co', paper()),
      ValidationError,
    );
    assert.equal(svc.store.school(school).hasCourse(code('COBOL')), false);
  });

  it('refuses to author into a school that does not exist', () => {
    const svc = services();
    assert.throws(
      () => svc.school.createCourse(schoolCode(1), code('COBOL'), 'COBOL Basics', paper()),
      SchoolNotFound,
    );
  });
});
