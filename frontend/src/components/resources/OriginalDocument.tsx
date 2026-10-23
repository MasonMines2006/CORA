import { useEffect, useState } from 'react';
import { HiOutlineArrowTopRightOnSquare } from 'react-icons/hi2';
import { getResourceFile } from '../../API/Index';
import { httpStatus } from '../Student/loadError';
import { buttonClass } from '../ui-kit/Button';
import InlineError from '../ui-kit/InlineError';
import Skeleton from '../ui-kit/Skeleton';

interface OriginalDocumentProps {
  /** The full file name, exactly as the API knows it. */
  fileName: string;
  /** A readable name for the frame's title, e.g. without ".pdf". */
  title: string;
}

/** What the frame is showing. The object URL only exists once the file has arrived. */
type FileState =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'error' }
  | { status: 'notFound' };

/**
 * The original uploaded PDF, shown in a frame.
 *
 * The file is fetched with our auth headers (an iframe src can't send them),
 * turned into a temporary `blob:` URL, and that URL is freed again when this
 * component goes away or shows a different file. Without the revoke, every
 * document opened would stay in memory until the tab closed.
 */
const OriginalDocument = ({ fileName, title }: OriginalDocumentProps) => {
  const [file, setFile] = useState<FileState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // Remembered here (not in state) so the cleanup below can always free it.
    let objectUrl: string | undefined;
    setFile({ status: 'loading' });
    getResourceFile(fileName, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setFile({ status: 'ready', url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setFile({ status: httpStatus(error) === 404 ? 'notFound' : 'error' });
        }
      });
    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [fileName, attempt]);

  if (file.status === 'loading') {
    return (
      <div aria-busy='true' aria-label='Loading the original document'>
        <Skeleton className='h-[75vh] w-full rounded-[16px]' />
      </div>
    );
  }
  if (file.status === 'notFound') {
    return (
      <InlineError title="The original file isn't available">
        Switch to Text to read this document passage by passage.
      </InlineError>
    );
  }
  if (file.status === 'error') {
    return (
      <InlineError title="Couldn't load the original file" onRetry={() => setAttempt((count) => count + 1)}>
        This is a problem reaching CORA, not with the document.
      </InlineError>
    );
  }

  return (
    <div className='min-w-0'>
      {/* Kept above the frame: on phones an inline PDF is cramped, and a new tab uses the phone's own viewer. */}
      <a
        href={file.url}
        target='_blank'
        rel='noopener noreferrer'
        className={buttonClass({ variant: 'secondary', size: 'sm', className: 'mb-3' })}
      >
        <HiOutlineArrowTopRightOnSquare aria-hidden='true' />
        Open in new tab
      </a>
      <iframe
        src={file.url}
        title={`${title} (original PDF)`}
        className='box-border block h-[75vh] w-full rounded-[16px] border border-red-100 bg-white'
      />
    </div>
  );
};

export default OriginalDocument;
