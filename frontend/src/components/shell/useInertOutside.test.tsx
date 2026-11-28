import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { useInertOutside } from './useInertOutside';

/** A page with a header, a main column holding the dialog, and a footer that was already inert. */
const Page = ({ isActive }: { isActive: boolean }) => {
  const dialog = useRef<HTMLDivElement>(null);
  useInertOutside(isActive, dialog);
  return (
    <div data-testid='root'>
      <header data-testid='header'>Header</header>
      <div data-testid='column'>
        <p data-testid='chat'>Chat thread</p>
        <div ref={dialog} data-testid='dialog'>
          <button type='button'>Close</button>
        </div>
      </div>
      <footer data-testid='footer' {...{ inert: '' }}>
        Footer
      </footer>
    </div>
  );
};

describe('useInertOutside', () => {
  it('makes everything outside the dialog inert, but not the dialog or its ancestors', () => {
    render(<Page isActive />);
    expect(screen.getByTestId('header')).toHaveAttribute('inert');
    expect(screen.getByTestId('chat')).toHaveAttribute('inert');
    expect(screen.getByTestId('dialog')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('column')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('root')).not.toHaveAttribute('inert');
  });

  it('does nothing while inactive', () => {
    render(<Page isActive={false} />);
    expect(screen.getByTestId('header')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('chat')).not.toHaveAttribute('inert');
  });

  it('restores the page when it turns off, leaving inert it did not add', () => {
    const { rerender } = render(<Page isActive />);
    rerender(<Page isActive={false} />);
    expect(screen.getByTestId('header')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('chat')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('footer')).toHaveAttribute('inert');
  });
});
