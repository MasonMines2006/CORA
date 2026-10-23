import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ShellAccount } from '../shell/account';
import ProfileView from './ProfileView';

const student: ShellAccount = {
  isAuthenticated: true,
  name: 'Jordan Reyes',
  email: 'jr@university.edu',
  role: 'student',
  onSignIn: vi.fn(),
  onSignOut: vi.fn(),
};

// ProfileView uses router <Link>s, so it needs a router around it.
const renderProfile = (account: ShellAccount, onProgress = vi.fn()) => {
  render(
    <MemoryRouter>
      <ProfileView account={account} onProgress={onProgress} />
    </MemoryRouter>
  );
  return { onProgress };
};

describe('ProfileView', () => {
  it("shows the signed-in person's name, email, initials and role", () => {
    renderProfile(student);
    expect(screen.getByRole('heading', { level: 1, name: 'Jordan Reyes' })).toBeInTheDocument();
    expect(screen.getAllByText('jr@university.edu').length).toBeGreaterThan(0);
    expect(screen.getByText('JR')).toBeInTheDocument();
    expect(screen.getByText('Student')).toBeInTheDocument();
  });

  it('links to change password and to progress, and signs out', () => {
    const { onProgress } = renderProfile(student);
    expect(screen.getByRole('link', { name: /change password/i })).toHaveAttribute('href', '/account/password');
    fireEvent.click(screen.getByRole('button', { name: /see my progress/i }));
    expect(onProgress).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(student.onSignOut).toHaveBeenCalled();
  });

  it('hides the admin area from students', () => {
    renderProfile(student);
    expect(screen.queryByRole('link', { name: /admin area/i })).not.toBeInTheDocument();
  });

  it('offers the admin area to TAs and admins', () => {
    renderProfile({ ...student, role: 'ta' });
    expect(screen.getByText('Teaching assistant')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /admin area/i })).toHaveAttribute('href', '/admin');
  });

  it('asks a guest to sign in instead of showing account details', () => {
    const onSignIn = vi.fn();
    renderProfile({ isAuthenticated: false, onSignIn, onSignOut: vi.fn() });
    expect(screen.getByRole('heading', { level: 1, name: 'Guest' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /change password/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign out/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(onSignIn).toHaveBeenCalled();
  });
});
