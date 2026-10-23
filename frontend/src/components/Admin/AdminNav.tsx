import { Link } from 'react-router-dom';

/** The admin pages that appear in the header. */
type AdminPage = 'materials' | 'users';

type Props = {
  current: AdminPage;
};

const PAGES: { page: AdminPage; label: string; to: string }[] = [
  { page: 'materials', label: 'Materials', to: '/admin' },
  { page: 'users', label: 'Users', to: '/admin/users' },
];

/**
 * Shared header for the admin area, so every admin page can reach the others.
 * The current page is plain text with aria-current, not a link to itself.
 */
export default function AdminNav({ current }: Props) {
  return (
    <header className='border-b border-slate-200 bg-white'>
      <nav
        className='mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 text-[14px] font-semibold'
        aria-label='Admin'
      >
        <span className='font-display text-[19px] font-bold'>cora admin</span>
        {PAGES.map(({ page, label, to }) =>
          (page === current ? (
            <span key={page} aria-current='page' className='text-red-700'>
              {label}
            </span>
          ) : (
            <Link key={page} to={to} className='text-slate-500 hover:text-slate-900'>
              {label}
            </Link>
          ))
        )}
        <Link to='/student' className='ml-auto text-slate-500 hover:text-slate-900'>
          View as student
        </Link>
      </nav>
    </header>
  );
}
