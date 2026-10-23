/**
 * Everyone with an account: change role, issue a reset link, deactivate.
 * You can't change your own role or deactivate yourself (the server refuses
 * too), so those controls are disabled or hidden on your own row.
 */
import React from 'react';
import { AdminUser, Role } from '../../API/authApi';
import { ROLE_NAMES } from '../Auth/JoinPage';

interface UsersTableProps {
  users: AdminUser[];
  myId: number | undefined;
  onRoleChange: (user: AdminUser, role: Role) => void;
  onActiveChange: (user: AdminUser, isActive: boolean) => void;
  onResetLink: (user: AdminUser) => void;
  onUnlock: (user: AdminUser) => void;
}

function formatDate(iso: string | null): string {
  if (!iso) {
    return '–';
  }
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const STATUS_STYLE: Record<AdminUser['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'font-semibold text-emerald-700' },
  // Amber (not red): it lifts by itself after 15 minutes, or an admin can unlock it.
  locked: { label: 'Locked (too many wrong passwords)', className: 'font-semibold text-amber-700' },
  deactivated: { label: 'Deactivated', className: 'font-semibold text-slate-500' },
};

const StatusLabel: React.FC<{ status: AdminUser['status'] }> = ({ status }) => (
  <span className={STATUS_STYLE[status].className}>{STATUS_STYLE[status].label}</span>
);

export const UsersTable: React.FC<UsersTableProps> = ({
  users,
  myId,
  onRoleChange,
  onActiveChange,
  onResetLink,
  onUnlock,
}) => (
  // Admin is desktop-first; on small screens the table scrolls inside its card.
  // `relative` keeps the cells' sr-only labels (position: absolute) inside this
  // scroller. Without it they escaped and made the whole page 540px wide on phones.
  <div className='relative overflow-x-auto rounded-[16px] border border-slate-200 bg-white'>
    <table className='w-full min-w-[720px] text-left text-[14px]'>
      <thead className='border-b border-slate-200 text-[12px] uppercase tracking-wider text-slate-500'>
        <tr>
          <th scope='col' className='px-4 py-3 font-semibold'>
            Person
          </th>
          <th scope='col' className='px-4 py-3 font-semibold'>
            Role
          </th>
          <th scope='col' className='px-4 py-3 font-semibold'>
            Status
          </th>
          <th scope='col' className='px-4 py-3 font-semibold'>
            Last sign-in
          </th>
          <th scope='col' className='px-4 py-3 font-semibold'>
            <span className='sr-only'>Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {users.map((user) => {
          const isMe = user.id === myId;
          // Locked = too many wrong passwords recently; the account itself is still active.
          const isActive = user.status !== 'deactivated';
          const isLocked = user.status === 'locked';
          const hasPassword = user.sign_in_method === 'password';
          return (
            <tr key={user.id} className='border-b border-slate-100 last:border-0'>
              <td className='px-4 py-3'>
                <p className='font-semibold text-slate-900'>
                  {user.name || '—'}
                  {isMe && ' (you)'}
                </p>
                <p className='text-slate-500'>{user.email}</p>
              </td>
              <td className='px-4 py-3'>
                <select
                  className='field py-1.5'
                  aria-label={`Role for ${user.email}`}
                  value={user.role}
                  disabled={isMe}
                  onChange={(event) => onRoleChange(user, event.target.value as Role)}
                >
                  {(['student', 'ta', 'admin'] as Role[]).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_NAMES[role]}
                    </option>
                  ))}
                  {user.role === 'test_full' && <option value='test_full'>{ROLE_NAMES.test_full}</option>}
                </select>
              </td>
              <td className='px-4 py-3'>
                <StatusLabel status={user.status} />
              </td>
              <td className='px-4 py-3 text-slate-500'>{formatDate(user.last_login)}</td>
              <td className='px-4 py-3'>
                <div className='flex justify-end gap-2'>
                  {isLocked && (
                    <button type='button' className='btn btn-secondary btn-sm' onClick={() => onUnlock(user)}>
                      Unlock
                    </button>
                  )}
                  {hasPassword && (
                    <button type='button' className='btn btn-ghost btn-sm' onClick={() => onResetLink(user)}>
                      Reset link
                    </button>
                  )}
                  {!isMe && (
                    <button
                      type='button'
                      className={isActive ? 'btn btn-ghost btn-sm text-red-700' : 'btn btn-secondary btn-sm'}
                      onClick={() => onActiveChange(user, !isActive)}
                    >
                      {isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

export default UsersTable;
