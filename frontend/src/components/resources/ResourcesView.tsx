import { useState } from 'react';
import { HiOutlineBookOpen, HiOutlineDocumentText, HiOutlineFolder, HiOutlineMagnifyingGlass } from 'react-icons/hi2';
import { ResourceDocument } from '../../API/Index';
import EmptyState from '../ui-kit/EmptyState';
import InlineError from '../ui-kit/InlineError';
import Skeleton from '../ui-kit/Skeleton';
import ResourceReader from './ResourceReader';
import { countsLabel, displayName, filterDocuments } from './resourcesModel';
import { useResources } from './useResources';

interface ResourcesViewProps {
  /** The open document's full file name, from the URL (`&doc=`). Undefined shows just the list. */
  selectedDoc?: string;
  /** Open a document, or pass undefined to go back to the list. */
  onSelectDoc: (fileName?: string) => void;
}

interface DocumentListProps {
  documents: ResourceDocument[];
  selectedDoc?: string;
  onSelectDoc: (fileName: string) => void;
}

const ListSkeleton = () => (
  <div className='space-y-2' aria-busy='true' aria-label='Loading course resources'>
    {[0, 1, 2, 3].map((key) => (
      <Skeleton key={key} className='h-16 w-full rounded-[12px]' />
    ))}
  </div>
);

/** The searchable list of documents. Each row is a real button, so Enter and Space open it too. */
const DocumentList = ({ documents, selectedDoc, onSelectDoc }: DocumentListProps) => {
  const [query, setQuery] = useState('');
  const matches = filterDocuments(documents, query);
  return (
    <div>
      <label htmlFor='resource-search' className='sr-only'>
        Search documents
      </label>
      <div className='relative'>
        <HiOutlineMagnifyingGlass
          className='pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400'
          aria-hidden='true'
        />
        <input
          id='resource-search'
          type='search'
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder='Search by name'
          className='box-border h-11 w-full rounded-[12px] border border-slate-200 bg-white pl-10 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-red-300 focus:outline-none focus:ring-2 focus:ring-red-100'
        />
      </div>
      {matches.length === 0 ? (
        <p className='mt-4 text-[14px] text-slate-500'>No documents match “{query.trim()}”.</p>
      ) : (
        <ul
          aria-label='Documents'
          className='scroll-thin mt-3 space-y-1 lg:max-h-[calc(100vh-260px)] lg:overflow-y-auto'
        >
          {matches.map((document) => {
            const isActive = document.file_name === selectedDoc;
            return (
              <li key={document.file_name}>
                <button
                  type='button'
                  onClick={() => onSelectDoc(document.file_name)}
                  aria-current={isActive ? 'true' : undefined}
                  title={document.file_name}
                  className={`flex w-full items-start gap-3 rounded-[12px] px-3 py-3 text-left ${
                    isActive ? 'bg-red-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`grid h-10 w-10 flex-none place-items-center rounded-[12px] text-red-600 ${
                      isActive ? 'bg-white' : 'bg-red-50'
                    }`}
                    aria-hidden='true'
                  >
                    <HiOutlineDocumentText className='h-5 w-5' />
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span className='block break-words text-[14.5px] font-semibold text-slate-900'>
                      {displayName(document.file_name)}
                    </span>
                    <span className='tabular mt-0.5 block text-[12.5px] text-slate-500'>{countsLabel(document)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

/**
 * The student Resources page: every published course document, like the
 * Resources folder in an LMS. On desktop the list and the reader sit side by
 * side; on phones the reader replaces the list and has its own back button.
 */
const ResourcesView = ({ selectedDoc, onSelectDoc }: ResourcesViewProps) => {
  const { documents, reload } = useResources();
  const hasDocuments = documents.status === 'ready' && documents.data.length > 0;
  // Two columns only when there is something for the right-hand one to show.
  const isSplit = Boolean(selectedDoc) || hasDocuments;
  // Whether the open document has its original PDF. False until the list loads,
  // so a document opened from a link shows its text first, then the PDF.
  const selectedHasFile =
    documents.status === 'ready' &&
    documents.data.some((document) => document.file_name === selectedDoc && document.has_file);

  return (
    <div className='mx-auto box-border max-w-[1120px] px-4 pb-10 pt-6 sm:px-8 lg:pt-10'>
      <header className={selectedDoc ? 'hidden lg:block' : ''}>
        <p className='text-[12px] font-semibold uppercase tracking-wider text-red-600'>Course resources</p>
        <h1 className='mt-1 font-display text-[28px] font-bold leading-[1.15] tracking-tight text-slate-900 sm:text-[34px]'>
          Everything published for this course
        </h1>
        <p className='mt-1 text-[14px] text-slate-500'>
          The lab handouts and notes CORA learns from. Open one to see the original, or read it passage by passage.
        </p>
      </header>

      <div
        className={`mt-6 ${isSplit ? 'lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start lg:gap-8' : ''}`}
      >
        {/* On phones an open document replaces the list. */}
        <div className={`min-w-0 ${selectedDoc ? 'hidden lg:block' : ''}`}>
          {documents.status === 'loading' && <ListSkeleton />}
          {documents.status === 'error' && (
            <InlineError title="Couldn't load the course resources" onRetry={reload}>
              This is a problem reaching CORA. The documents are still there.
            </InlineError>
          )}
          {documents.status === 'ready' && documents.data.length === 0 && (
            <EmptyState icon={<HiOutlineFolder className='h-6 w-6' />} title='Nothing has been published yet' boxed>
              When your instructor publishes course material, it will be listed here.
            </EmptyState>
          )}
          {hasDocuments && documents.status === 'ready' && (
            <DocumentList documents={documents.data} selectedDoc={selectedDoc} onSelectDoc={onSelectDoc} />
          )}
        </div>

        {selectedDoc && (
          <div className='min-w-0'>
            <ResourceReader
              key={selectedDoc}
              fileName={selectedDoc}
              hasFile={selectedHasFile}
              onBack={() => onSelectDoc(undefined)}
            />
          </div>
        )}
        {!selectedDoc && hasDocuments && (
          <div className='hidden min-w-0 rounded-[16px] border border-red-100 bg-red-50 lg:block'>
            <EmptyState icon={<HiOutlineBookOpen className='h-6 w-6' />} title='Pick a document to read'>
              It opens here, as the original PDF or as text.
            </EmptyState>
          </div>
        )}
      </div>
    </div>
  );
};

export default ResourcesView;
