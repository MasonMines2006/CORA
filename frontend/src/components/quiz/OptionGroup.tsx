import { KeyboardEvent, useRef } from 'react';
import OptionKey, { OptionLook } from './OptionKey';

interface OptionGroupProps {
  /** id of the question text that names this group. */
  labelledBy: string;
  /** Makes React keys unique per question, so options never carry state over to the next one. */
  idPrefix: string;
  options: string[];
  selected: number | null;
  isLocked: boolean;
  lookFor: (index: number) => OptionLook;
  onSelect: (index: number) => void;
  className?: string;
}

/** How far each key moves through the options. Home/End are handled separately. */
const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/**
 * A keyboard-friendly radio group of answer keys (the WAI-ARIA "radio group" pattern):
 * - the whole group is ONE Tab stop: the chosen option, or the first if none is chosen;
 * - arrow keys move to the next/previous option and choose it, wrapping at the ends;
 * - Home / End go to the first / last option.
 * While locked (feedback), arrows still move focus but never change the answer.
 */
const OptionGroup = ({
  labelledBy,
  idPrefix,
  options,
  selected,
  isLocked,
  lookFor,
  onSelect,
  className,
}: OptionGroupProps) => {
  const group = useRef<HTMLDivElement>(null);
  const tabStop = selected ?? 0;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const radios = Array.from(group.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []);
    const current = radios.indexOf(event.target as HTMLElement);
    if (current === -1) {
      return;
    }
    const last = radios.length - 1;
    let next: number;
    if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = last;
    } else if (event.key in STEP) {
      // Adding radios.length before % keeps the result positive, so ArrowUp on the first wraps to the last.
      next = (current + STEP[event.key] + radios.length) % radios.length;
    } else {
      return;
    }
    // Stop the arrow keys from also scrolling the page.
    event.preventDefault();
    radios[next].focus();
    if (!isLocked) {
      onSelect(next);
    }
  };

  return (
    <div ref={group} className={className} role='radiogroup' aria-labelledby={labelledBy} onKeyDown={onKeyDown}>
      {options.map((option, index) => (
        <OptionKey
          key={`${idPrefix}-${index}`}
          index={index}
          text={option}
          isSelected={selected === index}
          look={lookFor(index)}
          isLocked={isLocked}
          tabIndex={index === tabStop ? 0 : -1}
          onSelect={() => onSelect(index)}
        />
      ))}
    </div>
  );
};

export default OptionGroup;
