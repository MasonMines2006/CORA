import { MemoryRouter } from 'react-router-dom';
import { render as rtlRender, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SourceDrawer from './SourceDrawer';

// The source panels link to the Resources page, so every render needs a router.
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

vi.mock('../../API/Index', () => ({ getLearningSources: vi.fn() }));

/** Pretend the screen is a phone (below Tailwind's lg breakpoint) or a desktop. */
const setPhoneWidth = (isPhone: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: isPhone,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

const renderDrawer = () =>
  render(
    <div>
      <p>Chat thread</p>
      <SourceDrawer sources={['RTM.pdf']} index={0} passageCount={3} onSelect={vi.fn()} onClose={vi.fn()} />
    </div>
  );

describe('SourceDrawer', () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it('on a phone is a modal sheet: the chat behind it is inert', () => {
    setPhoneWidth(true);
    renderDrawer();
    expect(screen.getByRole('dialog', { name: 'RTM' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Chat thread')).toHaveAttribute('inert');
  });

  it('on a desktop is a side panel next to the chat, which stays usable', () => {
    setPhoneWidth(false);
    renderDrawer();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the original PDF' })).toHaveAttribute(
      'href',
      '/student?view=resources&doc=RTM.pdf'
    );
    expect(screen.getByText('Chat thread')).not.toHaveAttribute('inert');
  });
});
