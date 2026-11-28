import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_SESSIONS, storageKey, StoredSession } from './sessionStore';
import {
  clearSessions,
  entryPrefix,
  migrateSessions,
  pruneSessions,
  readSessions,
  saveSession,
} from './sessionPersistence';

const key = storageKey('learner');
const session = (id: string, updatedAt = 1): StoredSession => ({ id, mode: 'ask', title: id, updatedAt, turns: [] });

describe('per-conversation persistence', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('migrates legacy conversations without replacing a newer saved answer', () => {
    localStorage.setItem(key, JSON.stringify([session('old'), session('shared')]));
    saveSession(key, { ...session('shared', 2), title: 'Newer answer' });
    migrateSessions(key);
    expect(localStorage.getItem(key)).toBe('[]');
    expect(readSessions(key).map((item) => item.title)).toEqual(['Newer answer', 'old']);
  });

  it('keeps the legacy history if storage fills up during migration', () => {
    const legacy = JSON.stringify([session('keep')]);
    localStorage.setItem(key, legacy);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Quota exceeded');
    });
    migrateSessions(key);
    expect(localStorage.getItem(key)).toBe(legacy);
  });

  it('bounds disk retention and does not clear another account', () => {
    for (let i = 0; i < MAX_SESSIONS + 3; i += 1) {
      saveSession(key, session(`s-${i}`, i));
    }
    const other = storageKey('other');
    saveSession(other, session('protected'));
    pruneSessions(key);
    expect(Object.keys(localStorage).filter((name) => name.startsWith(entryPrefix(key)))).toHaveLength(MAX_SESSIONS);
    expect(readSessions(key).some((item) => item.id === 's-0')).toBe(false);
    clearSessions(key);
    expect(readSessions(other).map((item) => item.id)).toEqual(['protected']);
  });
  it('can clear saved history even when quota initially blocks the clear marker', () => {
    saveSession(key, session('remove'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('Quota exceeded');
    });
    clearSessions(key);
    expect(readSessions(key)).toEqual([]);
  });
});
