import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell';

const account = { isAuthenticated: true, name: 'Jordan Reyes', onSignIn: vi.fn(), onSignOut: vi.fn() };

const renderShell = (overrides: Partial<React.ComponentProps<typeof AppShell>> = {}) => {
  const props = {
    active: 'path' as const,
    onNavigate: vi.fn(),
    dueCount: 7,
    sessions: [{ id: 's-1', mode: 'ask' as const, title: 'Why decay heat matters', updatedAt: Date.now() }],
    onOpenSession: vi.fn(),
    onNewSession: vi.fn(),
    account,
    ...overrides,
  };
  render(
    <AppShell {...props}>
      <p>Page body</p>
    </AppShell>
  );
  return props;
};

describe('AppShell', () => {
  it('marks the current destination and shows cards due on Review', () => {
    renderShell();
    const [sidebarNav] = screen.getAllByRole('navigation', { name: 'Primary' });
    expect(within(sidebarNav).getByRole('button', { name: 'Path' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebarNav).getByRole('button', { name: /review 7 due/i })).toBeInTheDocument();
    expect(screen.getByText('Page body')).toBeInTheDocument();
  });

  it('navigates from the sidebar and opens recent sessions', () => {
    const props = renderShell();
    fireEvent.click(screen.getAllByRole('button', { name: 'Course graph' })[0]);
    expect(props.onNavigate).toHaveBeenCalledWith('graph');
    fireEvent.click(screen.getAllByRole('button', { name: /why decay heat matters/i })[0]);
    expect(props.onOpenSession).toHaveBeenCalledWith(expect.objectContaining({ id: 's-1' }));
  });

  it('links to course Resources from the sidebar and marks it when open', () => {
    const props = renderShell();
    fireEvent.click(screen.getAllByRole('button', { name: 'Resources' })[0]);
    expect(props.onNavigate).toHaveBeenCalledWith('resources');
  });

  it('shows Resources as the current page while it is open', () => {
    renderShell({ active: 'resources' });
    const [sidebarNav] = screen.getAllByRole('navigation', { name: 'Primary' });
    expect(within(sidebarNav).getByRole('button', { name: 'Resources' })).toHaveAttribute('aria-current', 'page');
  });

  it('offers Sign in to a guest instead of a name', () => {
    const onSignIn = vi.fn();
    renderShell({ account: { isAuthenticated: false, onSignIn, onSignOut: vi.fn() } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0]);
    expect(onSignIn).toHaveBeenCalled();
  });

  it('opens your profile from the name in the account card', () => {
    const props = renderShell();
    fireEvent.click(screen.getAllByRole('button', { name: /your profile/i })[0]);
    expect(props.onNavigate).toHaveBeenCalledWith('profile');
  });

  it('keeps the separate sign-out button working', () => {
    const onSignOut = vi.fn();
    renderShell({ account: { ...account, onSignOut } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    expect(onSignOut).toHaveBeenCalled();
  });

  it('lets a guest open the profile too, where they can sign in', () => {
    const props = renderShell({ account: { isAuthenticated: false, onSignIn: vi.fn(), onSignOut: vi.fn() } });
    fireEvent.click(screen.getAllByRole('button', { name: /your profile/i })[0]);
    expect(props.onNavigate).toHaveBeenCalledWith('profile');
  });

  it('closes the mobile menu after opening the profile', () => {
    const props = renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /your profile/i }));
    expect(props.onNavigate).toHaveBeenCalledWith('profile');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not add the profile to the phone tab bar', () => {
    renderShell();
    // Two "Primary" navs render: the sidebar's, then the phone tab bar (the last one).
    const navs = screen.getAllByRole('navigation', { name: 'Primary' });
    const tabBar = navs[navs.length - 1];
    expect(within(tabBar).getAllByRole('button')).toHaveLength(4);
    expect(within(tabBar).queryByRole('button', { name: /profile/i })).not.toBeInTheDocument();
  });

  it('opens the mobile menu, closes it with Escape, and hands focus back', () => {
    renderShell();
    const menuButton = screen.getByRole('button', { name: 'Open menu' });
    menuButton.focus();
    fireEvent.click(menuButton);

    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(dialog).getByRole('button', { name: 'Close menu' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();
  });

  it('makes the page behind the open menu inert, so Tab cannot leave the menu', () => {
    // The menu only exists below 1024px, so pretend to be a phone.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByText('Page body').closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: 'Menu' }).closest('[inert]')).toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('Page body').closest('[inert]')).toBeNull();
    window.matchMedia = originalMatchMedia;
  });

  it('leaves the page usable on a wide screen, where the menu is hidden', () => {
    // jsdom has no matchMedia, which useMediaQuery treats as "not a phone".
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByText('Page body').closest('[inert]')).toBeNull();
  });

  it('closes the mobile menu after picking a destination', () => {
    const props = renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Progress' }));
    expect(props.onNavigate).toHaveBeenCalledWith('progress');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
