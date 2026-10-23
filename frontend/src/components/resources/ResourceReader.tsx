import { useEffect, useState } from 'react';
import { HiOutlineArrowLeft } from 'react-icons/hi2';
import { getResourcePassages, ResourcePassage } from '../../API/Index';
import { httpStatus } from '../Student/loadError';
import Button from '../ui-kit/Button';
import InlineError from '../ui-kit/InlineError';
import Skeleton from '../ui-kit/Skeleton';
import OriginalDocument from './OriginalDocument';
import { displayName, PASSAGE_PAGE_SIZE, passageCountLabel } from './resourcesModel';

interface ResourceReaderProps {
  /** The full file name, exactly as the API knows it. */
  fileName: string;
  /** True when the server has the original file (the real PDF), so the reader can show it. */
  hasFile: boolean;
  /** Shows "All resources". Left out in the source popup, which has its own Close button. */
  onBack?: () => void;
}

/** Which way the reader is showing the document: the real PDF, or our extracted passages. */
type ReaderView = 'original' | 'text';

interface ViewToggleProps {
  view: ReaderView;
  onChange: (view: ReaderView) => void;
}

const VIEW_LABELS: Record<ReaderView, string> = { original: 'Original', text: 'Text' };

/** "Original | Text". Two toggle buttons; aria-pressed tells screen readers which one is on. */
const ViewToggle = ({ view, onChange }: ViewToggleProps) => (
  <div role='group' aria-label='Show the document as' className='mt-4 inline-flex rounded-full bg-slate-100 p-1'>
    {(['original', 'text'] as const).map((option) => {
      const isActive = option === view;
      return (
        <button
          key={option}
          type='button'
          aria-pressed={isActive}
          onClick={() => onChange(option)}
          className={`rounded-full px-4 py-1.5 text-[13px] font-semibold ${
            isActive ? 'bg-white text-red-600 shadow-sm' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {VIEW_LABELS[option]}
        </button>
      );
    })}
  </div>
);

/** 'notFound' is its own state because "this was unpublished" needs different words than "try again". */
type ReaderStatus = 'loading' | 'ready' | 'error' | 'notFound';

const PassageSkeleton = () => (
  <div className='mt-5 space-y-3' aria-busy='true' aria-label='Loading passages'>
    {[0, 1, 2].map((key) => (
      <Skeleton key={key} className='h-32 w-full rounded-[16px]' />
    ))}
  </div>
);

const PassageCard = ({ passage }: { passage: ResourcePassage }) => (
  <article className='rounded-[16px] border border-red-100 bg-white p-5 shadow-sm'>
    <p className='tabular text-[11px] font-semibold uppercase tracking-wider text-slate-400'>
      Passage {passage.index + 1}
    </p>
    {/* pre-wrap keeps the document's line breaks; break-words stops long URLs pushing the page sideways. */}
    <p className='mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-700'>{passage.text}</p>
  </article>
);

/**
 * One document: its original PDF (when the server has the file) or its
 * passages, in order, a page at a time. The parent keys this
 * component on the file name, so opening another document starts fresh.
 */
const ResourceReader = ({ fileName, hasFile, onBack }: ResourceReaderProps) => {
  // null means "the reader hasn't picked one": show the original when there is one.
  // Derived this way (not set once on mount) because `hasFile` can arrive a moment
  // after the reader opens, when the page was opened straight from a link.
  const [chosenView, setChosenView] = useState<ReaderView | null>(null);
  const view: ReaderView = hasFile ? (chosenView ?? 'original') : 'text';
  const [status, setStatus] = useState<ReaderStatus>('loading');
  const [passages, setPassages] = useState<ResourcePassage[]>([]);
  const [total, setTotal] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [hasLoadMoreFailed, setLoadMoreFailed] = useState(false);

  // The first page. `attempt` changes when the reader presses Try again.
  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    getResourcePassages(fileName, 0, PASSAGE_PAGE_SIZE, controller.signal)
      .then((page) => {
        setPassages(page.passages);
        setTotal(page.total);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStatus(httpStatus(error) === 404 ? 'notFound' : 'error');
        }
      });
    return () => controller.abort();
  }, [fileName, attempt]);

  // Later pages start where the last one ended, and are added to the end.
  const loadMore = () => {
    setLoadingMore(true);
    setLoadMoreFailed(false);
    getResourcePassages(fileName, passages.length, PASSAGE_PAGE_SIZE)
      .then((page) => {
        setPassages((previous) => [...previous, ...page.passages]);
        setTotal(page.total);
      })
      .catch(() => setLoadMoreFailed(true))
      .finally(() => setLoadingMore(false));
  };

  return (
    <section aria-labelledby='resource-reader-title' className='min-w-0'>
      {onBack && (
        <Button variant='ghost' size='sm' onClick={onBack} className='-ml-2'>
          <HiOutlineArrowLeft aria-hidden='true' />
          All resources
        </Button>
      )}
      <h2
        id='resource-reader-title'
        title={fileName}
        className='mt-2 break-words font-display text-[24px] font-bold tracking-tight text-slate-900'
      >
        {displayName(fileName)}
      </h2>
      {status === 'ready' && <p className='tabular mt-1 text-[13px] text-slate-500'>{passageCountLabel(total)}</p>}

      {hasFile && <ViewToggle view={view} onChange={setChosenView} />}

      {view === 'original' && (
        <div className='mt-4'>
          <OriginalDocument fileName={fileName} title={displayName(fileName)} />
        </div>
      )}

      {view === 'text' && (
        <>
          {status === 'loading' && <PassageSkeleton />}
          {status === 'error' && (
            <div className='mt-5'>
              <InlineError title="Couldn't load this document" onRetry={() => setAttempt((count) => count + 1)}>
                This is a problem reaching CORA, not with the document.
              </InlineError>
            </div>
          )}
          {status === 'notFound' && (
            <div className='mt-5'>
              <InlineError title='This document is no longer published'>
                Your instructor may have replaced or withdrawn it. Pick another from the list.
              </InlineError>
            </div>
          )}
          {status === 'ready' && passages.length === 0 && (
            <p className='mt-5 text-[14px] text-slate-500'>This document has no passages to show.</p>
          )}

          {passages.length > 0 && (
            <ol className='mt-5 space-y-3'>
              {passages.map((passage) => (
                <li key={passage.index}>
                  <PassageCard passage={passage} />
                </li>
              ))}
            </ol>
          )}

          {hasLoadMoreFailed && (
            <div className='mt-4'>
              <InlineError title="Couldn't load more passages" onRetry={loadMore} />
            </div>
          )}
          {status === 'ready' && passages.length < total && !hasLoadMoreFailed && (
            <div className='mt-5 flex flex-wrap items-center gap-3'>
              <Button variant='secondary' onClick={loadMore} disabled={isLoadingMore}>
                {isLoadingMore ? 'Loading…' : 'Load more'}
              </Button>
              <span className='tabular text-[13px] text-slate-500'>
                Showing {passages.length} of {total}
              </span>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default ResourceReader;
