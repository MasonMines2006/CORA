import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HiOutlineDocumentText, HiOutlineXMark } from 'react-icons/hi2';
import { useDialogFocus } from '../shell/useDialogFocus';
import ResourceReader from './ResourceReader';

/**
 * "Open the original PDF": opens the document in a popup over the page, so the
 * Ask answer or lesson step stays exactly where it was underneath.
 *
 * The popup reuses the Resources page's reader (Original PDF | Text), so it
 * shows the same file with the same published-only checks on the server.
 */
const OriginalPdfLink = ({ fileName }: { fileName: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type='button'
        onClick={() => setIsOpen(true)}
        className='inline-flex min-h-10 items-center gap-1.5 rounded-[8px] text-[13.5px] font-semibold text-red-700 underline'
      >
        <HiOutlineDocumentText className='h-4 w-4 flex-none' aria-hidden='true' />
        Open the original PDF
      </button>
      {isOpen && <DocumentPopup fileName={fileName} onClose={() => setIsOpen(false)} />}
    </>
  );
};

const DocumentPopup = ({ fileName, onClose }: { fileName: string; onClose: () => void }) => {
  const closeButton = useRef<HTMLButtonElement>(null);
  // Focus goes to Close, Escape closes, and focus returns to the button after.
  useDialogFocus(true, onClose, closeButton);
  // A portal puts the popup at the end of <body>, so it covers the whole app
  // even when it is opened from inside the narrow source side panel.
  return createPortal(
    <div
      className='fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 p-0 sm:p-6'
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label={`Original document: ${fileName}`}
        className='box-border flex w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-[20px]'
      >
        <div className='flex items-center justify-end border-b border-slate-100 px-3 py-2'>
          <button
            ref={closeButton}
            type='button'
            onClick={onClose}
            aria-label='Close document'
            className='grid h-10 w-10 place-items-center rounded-[8px] text-slate-500 hover:bg-slate-100'
          >
            <HiOutlineXMark className='h-6 w-6' aria-hidden='true' />
          </button>
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto px-5 pb-6'>
          {/* Every source shown in Ask, lessons and quizzes is a published document with its file on the server. */}
          <ResourceReader fileName={fileName} hasFile />
        </div>
      </div>
    </div>,
    document.body
  );
};

export default OriginalPdfLink;
