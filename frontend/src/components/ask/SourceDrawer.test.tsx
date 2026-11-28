import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render as rtlRender, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SourceDrawer from './SourceDrawer';

// The source panels link to the Resources page, so every render needs a router.
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

// The PDF popup's reader loads the file and its passages; these never resolve, so it just shows loading.
vi.mock('../../API/Index', () => ({
  getLearningSources: vi.fn(),
  getResourceFile: vi.fn(() => new Promise(() => {})),
  getResourcePassages: vi.fn(() => new Promise(() => {})),
}));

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
    fireEvent.click(screen.getByRole('button', { name: 'Open the original PDF' }));
    expect(screen.getByRole('dialog', { name: 'Original document: RTM.pdf' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close document' }));
    expect(screen.queryByRole('dialog', { name: 'Original document: RTM.pdf' })).not.toBeInTheDocument();
    expect(screen.getByText('Chat thread')).not.toHaveAttribute('inert');
  });
});
