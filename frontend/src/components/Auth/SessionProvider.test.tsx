import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SessionProvider from './SessionProvider';
import { useSession } from '../../context/session';
import { writeStoredSession } from './tokenStore';

const logout = vi.hoisted(() => vi.fn());
const getMe = vi.hoisted(() => vi.fn());
vi.mock('../../API/authApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../API/authApi')>();
  return { ...actual, logout: (...args: unknown[]) => logout(...args), getMe: () => getMe() };
});

const SignOutButton = () => {
  const session = useSession();
  return (
    <button type='button' onClick={session.signOut} disabled={!session.isAuthenticated}>
      Sign out
    </button>
  );
};

describe('SessionProvider sign-out', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    logout.mockReset().mockResolvedValue(undefined);
    getMe.mockResolvedValue({ id: 1, email: 'ada@school.edu', name: 'Ada', role: 'student' });
    // Don't actually navigate in jsdom.
    Object.defineProperty(window, 'location', { value: { ...originalLocation, assign: vi.fn() }, writable: true });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: originalLocation, writable: true });
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it('sends this session token to the server so it can be revoked', async () => {
    // The bug: the token was forgotten before the logout request went out,
    // so the server never learned which session to end.
    writeStoredSession({ token: 'tok-123', expires_at: '2030-01-01T00:00:00+00:00' }, false);
    render(
      <SessionProvider>
        <SignOutButton />
      </SessionProvider>
    );
    const button = await screen.findByRole('button', { name: 'Sign out' });
    await vi.waitFor(() => expect(button).toBeEnabled());

    act(() => {
      button.click();
    });

    await vi.waitFor(() => expect(logout).toHaveBeenCalledWith('tok-123'));
    expect(window.sessionStorage.getItem('cora.session')).toBeNull();
  });
});
