import { HiOutlineDocumentText } from 'react-icons/hi2';
import { Link } from 'react-router-dom';
import { toSearchParams } from '../Student/studentLocation';

/**
 * "Open the original PDF": jumps to this document on the Resources page, which
 * shows the uploaded file itself (and falls back to its text if there is none).
 *
 * It is an in-app link, not a new tab: the PDF has to be fetched with the
 * learner's sign-in or guest header, which a plain URL in a new tab can't send.
 * The Ask session and lesson are kept, so Back returns to where you were.
 */
const OriginalPdfLink = ({ fileName }: { fileName: string }) => {
  const search = toSearchParams({ view: 'resources', conceptId: '', doc: fileName }).toString();
  return (
    <Link
      to={`/student?${search}`}
      className='inline-flex min-h-10 items-center gap-1.5 rounded-[8px] text-[13.5px] font-semibold text-red-700 underline'
    >
      <HiOutlineDocumentText className='h-4 w-4 flex-none' aria-hidden='true' />
      Open the original PDF
    </Link>
  );
};

export default OriginalPdfLink;
