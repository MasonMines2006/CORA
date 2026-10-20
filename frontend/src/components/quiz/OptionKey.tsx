export type OptionLook = 'idle' | 'correct' | 'wrong';

interface OptionKeyProps {
  index: number;
  text: string;
  isSelected: boolean;
  look: OptionLook;
  /** True during feedback: the answer can't change, but the option stays focusable so it can still be read. */
  isLocked: boolean;
  /** 0 for the group's one Tab stop, -1 for the rest (OptionGroup decides). */
  tabIndex: 0 | -1;
  onSelect: () => void;
}

const LETTERS = 'ABCDEFGHI';

/**
 * One answer "key": letter tile + text, styled by `.option` in index.css.
 * It is a radio in a radiogroup, so screen readers say "B, −80 seconds, radio, checked".
 * Correct / wrong are shown with the letter tile fill AND the words in the
 * feedback sheet, never colour alone.
 *
 * Locked options use aria-disabled, not the `disabled` attribute: `disabled` removes a
 * button from the Tab order, which would hide the "(correct answer)" label from keyboard users.
 */
const OptionKey = ({ index, text, isSelected, look, isLocked, tabIndex, onSelect }: OptionKeyProps) => (
  <button
    type='button'
    role='radio'
    aria-checked={isSelected}
    aria-disabled={isLocked}
    tabIndex={tabIndex}
    onClick={isLocked ? undefined : onSelect}
    className={`option ${look === 'correct' ? 'is-correct' : ''} ${look === 'wrong' ? 'is-wrong' : ''}`}
  >
    <span className='letter' aria-hidden='true'>
      {LETTERS[index]}
    </span>
    <span>{text}</span>
    {look === 'correct' && <span className='sr-only'> (correct answer)</span>}
    {look === 'wrong' && <span className='sr-only'> (your answer, incorrect)</span>}
  </button>
);

export default OptionKey;
