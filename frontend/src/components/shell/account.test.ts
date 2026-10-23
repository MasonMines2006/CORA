import { describe, expect, it } from 'vitest';
import { canOpenAdmin, initialsFor, roleLabel } from './account';

describe('initialsFor', () => {
  it('uses first and last name', () => {
    expect(initialsFor('Jordan Lee Reyes')).toBe('JR');
    expect(initialsFor('mason')).toBe('M');
  });

  it('falls back to the email, then to a question mark', () => {
    expect(initialsFor(undefined, 'jr@university.edu')).toBe('J');
    expect(initialsFor('  ', '')).toBe('?');
  });
});

describe('roleLabel', () => {
  it('names each role in plain words', () => {
    expect(roleLabel('student')).toBe('Student');
    expect(roleLabel('ta')).toBe('Teaching assistant');
    expect(roleLabel('admin')).toBe('Admin');
  });

  it('treats a missing or unknown role as a student', () => {
    expect(roleLabel(undefined)).toBe('Student');
    expect(roleLabel('something-new')).toBe('Student');
  });
});

describe('canOpenAdmin', () => {
  it('lets only admins and TAs into the admin area', () => {
    expect(canOpenAdmin('admin')).toBe(true);
    expect(canOpenAdmin('ta')).toBe(true);
    expect(canOpenAdmin('student')).toBe(false);
    expect(canOpenAdmin(undefined)).toBe(false);
  });
});
