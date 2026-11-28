import { loadSessions, MAX_SESSIONS, StoredSession } from './sessionStore';

// One localStorage item per conversation: an older tab can no longer replace
// another tab's entire history when it records a lesson or finishes an answer.
export const entryPrefix = (key: string) => `${key}.entry.`;
export const epochKey = (key: string) => `${key}.cleared`;
export const sessionEpoch = (key: string): string => {
  try {
    return window.localStorage.getItem(epochKey(key)) ?? '';
  } catch {
    return '';
  }
};
const entryKey = (key: string, id: string) => `${entryPrefix(key)}${encodeURIComponent(id)}`;

export const mergeSessions = (first: StoredSession[], second: StoredSession[]): StoredSession[] => {
  const sessions = new Map(first.map((item) => [item.id, item]));
  for (const item of second) {
    const existing = sessions.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      sessions.set(item.id, item);
    }
  }
  return [...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SESSIONS);
};

export const readSessions = (key: string, settlePending = false): StoredSession[] => {
  try {
    let sessions = loadSessions(window.localStorage.getItem(key), settlePending);
    const prefix = entryPrefix(key);
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const name = window.localStorage.key(i);
      if (name?.startsWith(prefix)) {
        sessions = mergeSessions(sessions, loadSessions(window.localStorage.getItem(name), settlePending));
      }
    }
    return sessions;
  } catch {
    return [];
  }
};

export const saveSession = (key: string, session: StoredSession) => {
  try {
    window.localStorage.setItem(entryKey(key, session.id), JSON.stringify([session]));
    return true;
  } catch {
    // The hook keeps its in-memory conversation if browser storage is full or blocked.
    return false;
  }
};

export const migrateSessions = (key: string) => {
  try {
    const legacy = loadSessions(window.localStorage.getItem(key), false);
    for (const session of legacy) {
      if (window.localStorage.getItem(entryKey(key, session.id)) === null) {
        // Do not mark migration complete unless every legacy entry was saved.
        window.localStorage.setItem(entryKey(key, session.id), JSON.stringify([session]));
      }
    }
    // Preserve the old key as a migration marker, without another whole-list writer.
    window.localStorage.setItem(key, '[]');
  } catch {
    // Private browsing can deny storage entirely.
  }
};

export const clearSessions = (key: string) => {
  // Write the marker before deleting when possible. A full store may need the
  // old conversations removed first to make room for this small marker.
  const epoch = `${Date.now()}-${Math.random()}`;
  const markCleared = () => {
    try {
      window.localStorage.setItem(epochKey(key), epoch);
      return true;
    } catch {
      return false;
    }
  };
  const marked = markCleared();
  try {
    const names = Object.keys(window.localStorage).filter((name) => name === key || name.startsWith(entryPrefix(key)));
    names.forEach((name) => window.localStorage.removeItem(name));
  } catch {
    // The in-memory list is still cleared by the hook.
  }
  if (!marked) {
    markCleared();
  }
};

export const pruneSessions = (key: string) => {
  try {
    const keep = new Set(readSessions(key).map((session) => entryKey(key, session.id)));
    const expired = Object.keys(window.localStorage).filter(
      (name) => name.startsWith(entryPrefix(key)) && !keep.has(name)
    );
    expired.forEach((name) => window.localStorage.removeItem(name));
  } catch {
    // Retention is best-effort when storage is unavailable.
  }
};
