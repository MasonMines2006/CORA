import { useCallback, useEffect, useRef, useState } from 'react';
import { SessionMode } from '../shell/types';
import { recordActivity, StoredSession, storageKey, withSession } from './sessionStore';
import {
  clearSessions,
  entryPrefix,
  epochKey,
  sessionEpoch,
  mergeSessions,
  migrateSessions,
  pruneSessions,
  readSessions,
  saveSession,
} from './sessionPersistence';

/** Recent sessions for one person, synchronized with other tabs on this device. */
export const useSessionStore = (userKey: string | undefined) => {
  const key = storageKey(userKey);
  const [store, setStore] = useState(() => ({ key, epoch: sessionEpoch(key), sessions: readSessions(key, true) }));
  const latest = useRef(store);
  latest.current = store;
  const unsaved = useRef({ key, ids: new Set<string>() });
  if (unsaved.current.key !== key) {
    unsaved.current = { key, ids: new Set<string>() };
  }
  if (store.key !== key) {
    const next = { key, epoch: sessionEpoch(key), sessions: readSessions(key, true) };
    latest.current = next;
    setStore(next);
  }

  useEffect(() => {
    migrateSessions(key);
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== window.localStorage) {
        return;
      }
      if (
        event.key !== null &&
        event.key !== key &&
        event.key !== epochKey(key) &&
        !event.key.startsWith(entryPrefix(key))
      ) {
        return;
      }
      const epoch = sessionEpoch(key);
      let sessions = readSessions(key);
      if (event.key === null || latest.current.epoch !== epoch) {
        unsaved.current.ids.clear();
      } else {
        // Another tab must not discard a reply that could not be saved because
        // storage was full. Only an explicit clear may discard those local edits.
        for (const session of latest.current.sessions) {
          if (unsaved.current.ids.has(session.id)) {
            sessions = withSession(sessions, session);
          }
        }
      }
      const next = { key, epoch, sessions };
      latest.current = next;
      setStore(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const setSessions = useCallback(
    (change: (list: StoredSession[]) => StoredSession[]) => {
      if (latest.current.key !== key) {
        return;
      }
      // Read fresh data before a mutation, even when the browser has not yet
      // delivered the other tab's storage event. Only changed entries are saved.
      const epoch = sessionEpoch(key);
      const memory = latest.current.epoch === epoch ? latest.current.sessions : [];
      if (latest.current.epoch !== epoch) {
        unsaved.current.ids.clear();
      }
      let before = mergeSessions(memory, readSessions(key));
      for (const session of memory) {
        if (unsaved.current.ids.has(session.id)) {
          before = withSession(before, session);
        }
      }
      const sessions = change(before);
      for (const session of sessions) {
        if (before.find((item) => item.id === session.id) !== session) {
          if (saveSession(key, session)) {
            unsaved.current.ids.delete(session.id);
          } else {
            unsaved.current.ids.add(session.id);
          }
        }
      }
      pruneSessions(key);
      const next = { key, epoch, sessions };
      latest.current = next;
      setStore(next);
    },
    [key]
  );

  const upsert = useCallback(
    (session: StoredSession) => setSessions((list) => withSession(list, session)),
    [setSessions]
  );
  const update = useCallback(
    (id: string, change: (session: StoredSession) => StoredSession) => {
      setSessions((list) => {
        const current = list.find((item) => item.id === id);
        return current ? withSession(list, change(current)) : list;
      });
    },
    [setSessions]
  );
  const record = useCallback(
    (mode: Exclude<SessionMode, 'ask'>, conceptId: string, title: string) =>
      setSessions((list) => recordActivity(list, { mode, conceptId, title })),
    [setSessions]
  );

  const clear = useCallback(() => {
    clearSessions(key);
    unsaved.current.ids.clear();
    const next = { key, epoch: sessionEpoch(key), sessions: [] };
    latest.current = next;
    setStore(next);
  }, [key]);

  return { sessions: store.key === key ? store.sessions : [], upsert, update, record, clear };
};
