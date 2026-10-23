import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AdminShell, { AdminPage } from './AdminShell';

const renderShell = (current: AdminPage) =>
  render(
    <MemoryRouter>
      <AdminShell current={current}>
        <p>page body</p>
      </AdminShell>
    </MemoryRouter>
  );

describe('AdminShell', () => {
  it('groups every existing admin destination under a named section', () => {
    renderShell('materials');
    const nav = screen.getByRole('navigation', { name: 'Admin' });

    const expected: [string, string][] = [
      ['Materials', '/admin'],
      ['Graph builder \\(advanced\\)', '/app'],
      ['Lessons', '/admin/lessons'],
      ['Tutor settings', '/admin/tutor'],
      ['Enrollment & invites', '/admin/enrollment'],
      ['People', '/admin/users'],
      ['Path', '/student'],
      ['Ask', '/student?view=ask'],
      ['Course graph', '/student?view=graph'],
    ];
    for (const [name, href] of expected) {
      expect(within(nav).getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute('href', href);
    }
    for (const heading of ['Course', 'Teaching', 'People', 'Student view']) {
      expect(within(nav).getByText(heading, { selector: 'h2' })).toBeInTheDocument();
    }
  });

  it('marks only the current page', () => {
    renderShell('people');
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAccessibleName(/^People/);
  });

  it('renders the page inside main', () => {
    renderShell('materials');
    expect(within(screen.getByRole('main')).getByText('page body')).toBeInTheDocument();
  });
});
