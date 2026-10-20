import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OptionGroup from './OptionGroup';
import { OptionLook } from './OptionKey';

const options = ['−8 s', '−80 s', '−180 s', '−800 s'];
const idle = (): OptionLook => 'idle';

const renderGroup = (overrides: Partial<React.ComponentProps<typeof OptionGroup>> = {}) => {
  const props = {
    labelledBy: 'q',
    idPrefix: 'q-1',
    options,
    selected: null,
    isLocked: false,
    lookFor: idle,
    onSelect: vi.fn(),
    ...overrides,
  };
  const view = render(
    <>
      <p id='q'>After a scram the stable period is about?</p>
      <OptionGroup {...props} />
    </>
  );
  return { props, ...view };
};

const radios = () => screen.getAllByRole('radio');
const tabStops = () => radios().filter((radio) => radio.tabIndex === 0);

describe('OptionGroup', () => {
  it('is one Tab stop: the first option until something is chosen', () => {
    renderGroup();
    expect(screen.getByRole('radiogroup', { name: /stable period/ })).toBeInTheDocument();
    expect(tabStops()).toEqual([radios()[0]]);
  });

  it('puts the Tab stop on the chosen option', () => {
    renderGroup({ selected: 2 });
    expect(tabStops()).toEqual([radios()[2]]);
  });

  it('arrow keys choose the next or previous option, wrapping at the ends', () => {
    const { props, rerender } = renderGroup({ selected: 0 });
    radios()[0].focus();

    fireEvent.keyDown(radios()[0], { key: 'ArrowDown' });
    expect(props.onSelect).toHaveBeenLastCalledWith(1);
    expect(radios()[1]).toHaveFocus();

    fireEvent.keyDown(radios()[1], { key: 'ArrowUp' });
    expect(props.onSelect).toHaveBeenLastCalledWith(0);

    fireEvent.keyDown(radios()[0], { key: 'ArrowLeft' });
    expect(props.onSelect).toHaveBeenLastCalledWith(3);
    expect(radios()[3]).toHaveFocus();

    rerender(<OptionGroup {...props} selected={3} />);
    fireEvent.keyDown(radios()[3], { key: 'ArrowRight' });
    expect(props.onSelect).toHaveBeenLastCalledWith(0);
  });

  it('Home and End jump to the first and last option', () => {
    const { props } = renderGroup({ selected: 1 });
    fireEvent.keyDown(radios()[1], { key: 'End' });
    expect(props.onSelect).toHaveBeenLastCalledWith(3);
    fireEvent.keyDown(radios()[3], { key: 'Home' });
    expect(props.onSelect).toHaveBeenLastCalledWith(0);
  });

  it('when locked for feedback, options stay focusable and readable but cannot change', () => {
    const { props } = renderGroup({ selected: 1, isLocked: true });
    radios().forEach((radio) => {
      expect(radio).not.toBeDisabled();
      expect(radio).toHaveAttribute('aria-disabled', 'true');
    });

    fireEvent.click(radios()[2]);
    fireEvent.keyDown(radios()[1], { key: 'ArrowDown' });
    expect(props.onSelect).not.toHaveBeenCalled();
    // Arrows still move focus, so a screen reader user can hear which answer was correct.
    expect(radios()[2]).toHaveFocus();
  });
});
