import { useEffect, useId, useState } from 'react';
import { getLearningSources, LearningSourcePassage } from '../../API/Index';
import OriginalPdfLink from '../resources/OriginalPdfLink';

interface PublishedSourcesProps {
  conceptId: string;
  sources: string[];
}

type PassageLoad = { status: 'loading' | 'error' } | { status: 'ready'; passages: LearningSourcePassage[] };

/** Open published passages in place, keeping the lesson step or quiz answer intact. */
const PublishedSources = ({ conceptId, sources }: PublishedSourcesProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [load, setLoad] = useState<PassageLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const panelId = useId();

  useEffect(() => {
    if (!selected) {
      return undefined;
    }
    const controller = new AbortController();
    setLoad({ status: 'loading' });
    getLearningSources(conceptId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setLoad({ status: 'ready', passages: data.passages });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoad({ status: 'error' });
        }
      });
    return () => controller.abort();
  }, [conceptId, selected, attempt]);

  if (!sources.length) {
    return null;
  }
  const passages = load.status === 'ready' ? load.passages.filter((passage) => passage.source === selected) : [];
  return (
    <section className='mt-8' aria-label='Published sources'>
      <h2 className='text-[12px] font-semibold uppercase tracking-wider text-slate-500'>Written from</h2>
      <ul className='mt-2 flex flex-wrap gap-2'>
        {sources.map((source) => (
          <li key={source}>
            <button
              type='button'
              aria-label={`Open source ${source}`}
              aria-expanded={selected === source}
              aria-controls={selected === source ? panelId : undefined}
              className='min-h-10 rounded-[8px] border border-red-100 bg-red-50 px-3 py-2 text-left font-code text-[12px] text-red-700 underline'
              onClick={() => setSelected(selected === source ? null : source)}
            >
              {source}
            </button>
          </li>
        ))}
      </ul>
      {selected && (
        <section
          id={panelId}
          className='mt-3 rounded-[12px] border border-slate-200 bg-slate-50 p-4'
          aria-label={`Published passages from ${selected}`}
        >
          <div className='flex items-start justify-between gap-3'>
            <h3 className='break-words font-semibold'>{selected}</h3>
            <button
              type='button'
              className='min-h-10 flex-none px-2 text-sm text-red-700 underline'
              onClick={() => setSelected(null)}
            >
              Close sources
            </button>
          </div>
          <OriginalPdfLink fileName={selected} />
          <div aria-live='polite'>
            {load.status === 'loading' && <p>Loading published passages…</p>}
            {load.status === 'error' && (
              <p>
                Couldn&apos;t load this source.{' '}
                <button
                  type='button'
                  className='min-h-10 text-red-700 underline'
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Try again
                </button>
              </p>
            )}
            {load.status === 'ready' && passages.length === 0 && (
              <p>No passage from this document is available in this preview.</p>
            )}
            {passages.map((passage) => (
              <blockquote
                key={passage.id}
                className='mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap border-l-2 border-red-200 pl-3 text-sm leading-relaxed'
                tabIndex={0}
                aria-label={`Passage from ${selected}`}
              >
                {passage.text}
              </blockquote>
            ))}
          </div>
        </section>
      )}
    </section>
  );
};

export default PublishedSources;
