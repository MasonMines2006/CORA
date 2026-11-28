import { Link } from 'react-router-dom';
import { HiOutlineArrowRightOnRectangle, HiOutlineChartBar, HiOutlineKey, HiOutlineShieldCheck } from 'react-icons/hi2';
import { canOpenAdmin, initialsFor, roleLabel, ShellAccount } from '../shell/account';
import Button from '../ui-kit/Button';

interface ProfileViewProps {
  account: ShellAccount;
  /** Go to the Progress view (it lives in the student app, so it is a view change, not a link). */
  onProgress: () => void;
}

/**
 * "Your profile": opened by clicking your name in the sidebar, or Account on
 * the Progress page. It shows only what the session really knows about you
 * (name, email, role), plus the account actions that already exist elsewhere.
 *
 * Change password and Admin area are real routes outside the student app, so
 * they are router <Link>s. "See my progress" is a view inside the app, so it
 * is a button that changes the ?view= in the URL instead.
 */
const ProfileView = ({ account, onProgress }: ProfileViewProps) => {
  const name = account.isAuthenticated ? account.name || account.email || 'Signed in' : 'Guest';
  return (
    <div className='mx-auto max-w-[720px] px-4 pb-10 pt-6 sm:px-8 lg:pt-10'>
      <div className='flex items-center gap-4'>
        <span
          className='grid h-16 w-16 flex-none place-items-center rounded-[16px] bg-slate-900 font-display text-[22px] font-bold text-white'
          aria-hidden='true'
        >
          {account.isAuthenticated ? initialsFor(account.name, account.email) : 'G'}
        </span>
        <div className='min-w-0 flex-1'>
          <h1 className='truncate font-display text-[28px] font-bold tracking-tight'>{name}</h1>
          <p className='truncate text-[14px] text-slate-500'>{account.email ?? 'Not signed in'}</p>
        </div>
      </div>

      {account.isAuthenticated ? <SignedInDetails account={account} /> : <GuestPrompt account={account} />}

      <div className='mt-4 flex flex-wrap gap-2'>
        <Button variant='secondary' onClick={onProgress}>
          <HiOutlineChartBar aria-hidden='true' />
          See my progress
        </Button>
      </div>
    </div>
  );
};

const SignedInDetails = ({ account }: { account: ShellAccount }) => (
  <section className='panel-quiet mt-6 p-5' aria-labelledby='profile-account-h'>
    <h2 id='profile-account-h' className='font-semibold'>
      Account
    </h2>
    <dl className='mt-3 space-y-2 text-[14px]'>
      <div className='flex justify-between gap-3'>
        <dt className='text-slate-500'>Email</dt>
        {/* min-w-0 lets a long address shrink and truncate instead of widening the page. */}
        <dd className='min-w-0 truncate'>{account.email ?? 'None'}</dd>
      </div>
      <div className='flex justify-between gap-3'>
        <dt className='text-slate-500'>Role</dt>
        <dd>{roleLabel(account.role)}</dd>
      </div>
    </dl>
    <div className='mt-4 flex flex-wrap gap-2'>
      <Link to='/account/password' className='btn btn-secondary btn-sm'>
        <HiOutlineKey aria-hidden='true' />
        Change password
      </Link>
      {canOpenAdmin(account.role) && (
        <Link to='/admin' className='btn btn-secondary btn-sm'>
          <HiOutlineShieldCheck aria-hidden='true' />
          Admin area
        </Link>
      )}
      <Button variant='ghost' size='sm' onClick={account.onSignOut}>
        <HiOutlineArrowRightOnRectangle aria-hidden='true' />
        Sign out
      </Button>
    </div>
  </section>
);

const GuestPrompt = ({ account }: { account: ShellAccount }) => (
  <section className='panel-quiet mt-6 p-5' aria-labelledby='profile-guest-h'>
    <h2 id='profile-guest-h' className='font-semibold'>
      You're browsing as a guest
    </h2>
    <p className='mt-2 text-[14px] text-slate-500'>
      Your progress is kept in this browser only. Sign in to keep it with your account on any device.
    </p>
    <Button size='sm' className='mt-4' onClick={account.onSignIn}>
      Sign in
    </Button>
  </section>
);

export default ProfileView;
