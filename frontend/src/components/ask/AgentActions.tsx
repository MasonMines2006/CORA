import { HiOutlineBolt, HiOutlineBookOpen } from 'react-icons/hi2';
import { ModeActions } from '../shell/types';
import Button from '../ui-kit/Button';
import { AgentAction } from './askModel';

interface AgentActionsProps {
  actions: AgentAction[];
  onGuide: ModeActions['onGuide'];
  onQuiz: ModeActions['onQuiz'];
}

/** The button text for one suggestion. The arrow is decoration, so screen readers skip it. */
const label = (action: AgentAction) => {
  if (action.type === 'quiz') {
    return `Start the ${action.conceptName} quiz`;
  }
  return `Open the ${action.conceptName} lesson`;
};

/**
 * Next steps the Ask agent suggested under its answer: one card per action.
 * A quiz opens Quiz mode; a lesson opens Guide mode (onGuide) on that concept.
 * Real <button>s, so Tab + Enter/Space work without extra code.
 */
const AgentActions = ({ actions, onGuide, onQuiz }: AgentActionsProps) => {
  if (actions.length === 0) {
    return null;
  }
  return (
    <ul className='mt-5 grid gap-2' aria-label='Suggested next steps'>
      {actions.map((action) => {
        const isQuiz = action.type === 'quiz';
        const Icon = isQuiz ? HiOutlineBolt : HiOutlineBookOpen;
        return (
          <li
            key={`${action.type}-${action.conceptId}`}
            className='flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-red-100 bg-red-50 p-4'
          >
            <div className='flex min-w-0 items-center gap-3'>
              <span className='grid h-10 w-10 flex-none place-items-center rounded-xl bg-white text-red-600'>
                <Icon className='h-5 w-5' aria-hidden='true' />
              </span>
              <div className='min-w-0'>
                <p className='text-[11px] font-semibold uppercase tracking-wider text-red-600'>
                  {isQuiz ? 'Quiz' : 'Lesson'}
                </p>
                <p className='truncate text-[14px] font-semibold text-slate-900'>{action.conceptName}</p>
              </div>
            </div>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => (isQuiz ? onQuiz(action.conceptId) : onGuide(action.conceptId))}
            >
              {label(action)}
              <span aria-hidden='true'>→</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
};

export default AgentActions;
