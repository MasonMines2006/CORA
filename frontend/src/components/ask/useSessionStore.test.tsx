import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageKey } from './sessionStore';
import { useSessionStore } from './useSessionStore';

describe('useSessionStore', () => {
  beforeEach(() => window.localStorage.clear());

  it('saves sessions per person and reloads them', () => {
    const { result, unmount } = renderHook(() => useSessionStore('a@x.edu'));
    act(() => result.current.record('guide', 'period', 'Reactor period'));
    unmount();
    const again = renderHook(() => useSessionStore('a@x.edu'));
    expect(again.result.current.sessions.map((session) => session.title)).toEqual(['Reactor period']);
  });

  it('never writes one person’s sessions under another’s key when the user changes', () => {
    const { result, rerender } = renderHook(({ user }) => useSessionStore(user), { initialProps: { user: 'a@x.edu' } });
    act(() => result.current.record('quiz', 'period', 'Reactor period'));
    rerender({ user: 'b@x.edu' });
    expect(result.current.sessions).toEqual([]);
    expect(window.localStorage.getItem(storageKey('b@x.edu'))).toBe('[]');
  });

  it('clears on request (sign-out)', () => {
    const { result } = renderHook(() => useSessionStore(undefined));
    act(() => result.current.record('guide', 'period', 'Reactor period'));
    act(() => result.current.clear());
    expect(result.current.sessions).toEqual([]);
  });
  it('keeps a completed chat when another tab records a lesson from an older list', () => {
    const first = renderHook(() => useSessionStore(undefined));
    const second = renderHook(() => useSessionStore(undefined));
    act(() =>
      first.result.current.upsert({
        id: 's-chat',
        mode: 'ask',
        title: 'Scram',
        updatedAt: 10,
        turns: [
          {
            id: 'answer',
            role: 'cora',
            question: 'Scram?',
            reply: {
              kind: 'answer',
              text: 'A shutdown.',
              sources: ['Manual.pdf'],
              passageCount: 1,
            },
          },
        ],
      })
    );
    act(() => second.result.current.record('guide', 'reactor', 'Reactor'));
    const reloaded = renderHook(() => useSessionStore(undefined));
    expect(reloaded.result.current.sessions.map((item) => item.id)).toContain('s-chat');
    expect(reloaded.result.current.sessions.find((item) => item.id === 's-chat')?.turns?.[0]).toMatchObject({
      reply: { kind: 'answer', text: 'A shutdown.' },
    });
  });

  it('updates an already-open sidebar when another tab writes or clears sessions', () => {
    const first = renderHook(() => useSessionStore(undefined));
    const second = renderHook(() => useSessionStore(undefined));
    act(() => first.result.current.record('quiz', 'reactor', 'Reactor'));
    const changedKey = window.localStorage.key(window.localStorage.length - 1);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: changedKey })));
    expect(second.result.current.sessions.map((item) => item.title)).toEqual(['Reactor']);
    act(() => first.result.current.clear());
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: changedKey })));
    expect(second.result.current.sessions).toEqual([]);
    act(() => second.result.current.update('quiz-reactor', (item) => ({ ...item, title: 'Must stay gone' })));
    expect(renderHook(() => useSessionStore(undefined)).result.current.sessions).toEqual([]);
  });

  it('preserves a pending answer when another tab records an unrelated quiz', () => {
    const first = renderHook(() => useSessionStore(undefined));
    const second = renderHook(() => useSessionStore(undefined));
    act(() =>
      first.result.current.upsert({
        id: 's-pending',
        mode: 'ask',
        title: 'Why?',
        updatedAt: 10,
        turns: [{ id: 'reply', role: 'cora', question: 'Why?', reply: { kind: 'pending' } }],
      })
    );
    act(() => second.result.current.record('quiz', 'reactor', 'Reactor'));
    act(() =>
      first.result.current.update('s-pending', (item) => ({
        ...item,
        updatedAt: 20,
        turns: [
          {
            id: 'reply',
            role: 'cora',
            question: 'Why?',
            reply: {
              kind: 'answer',
              text: 'Because.',
              sources: ['Manual.pdf'],
              passageCount: 1,
            },
          },
        ],
      }))
    );
    expect(
      renderHook(() => useSessionStore(undefined)).result.current.sessions.find((item) => item.id === 's-pending')
        ?.turns?.[0]
    ).toMatchObject({ reply: { kind: 'answer' } });
  });
  it('does not resurrect a cleared conversation if a late reply beats the storage event', () => {
    const first = renderHook(() => useSessionStore(undefined));
    act(() => first.result.current.upsert({ id: 's-late', mode: 'ask', title: 'Old', updatedAt: 10, turns: [] }));
    const second = renderHook(() => useSessionStore(undefined));
    act(() => second.result.current.clear());
    act(() => first.result.current.update('s-late', (item) => ({ ...item, title: 'Late answer' })));
    expect(renderHook(() => useSessionStore(undefined)).result.current.sessions).toEqual([]);
  });
  it('keeps an unsaved completed answer when another tab sends a storage event', () => {
    const first = renderHook(() => useSessionStore(undefined));
    act(() =>
      first.result.current.upsert({
        id: 's-quota',
        mode: 'ask',
        title: 'Question',
        updatedAt: 10,
        turns: [{ id: 'reply', role: 'cora', question: 'Why?', reply: { kind: 'pending' } }],
      })
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('Quota exceeded');
    });
    act(() =>
      first.result.current.update('s-quota', (item) => ({
        ...item,
        turns: [
          {
            id: 'reply',
            role: 'cora',
            question: 'Why?',
            reply: {
              kind: 'answer',
              text: 'Completed in memory.',
              sources: ['A.pdf'],
              passageCount: 1,
            },
          },
        ],
      }))
    );
    vi.restoreAllMocks();
    const second = renderHook(() => useSessionStore(undefined));
    act(() => second.result.current.record('quiz', 'reactor', 'Reactor'));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: storageKey(undefined) })));
    expect(first.result.current.sessions.find((item) => item.id === 's-quota')?.turns?.[0]).toMatchObject({
      reply: { kind: 'answer', text: 'Completed in memory.' },
    });
  });
});
