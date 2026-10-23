import { ReactNode } from 'react';
import { IconType } from 'react-icons';
import {
  HiOutlineChatBubbleOvalLeft,
  HiOutlineAcademicCap,
  HiOutlineAdjustmentsHorizontal,
  HiOutlineCloudArrowUp,
  HiOutlineDocumentCheck,
  HiOutlineMap,
  HiOutlineShare,
  HiOutlineUserGroup,
  HiOutlineUserPlus,
} from 'react-icons/hi2';
import { Link } from 'react-router-dom';
import CoraMark from '../ui-kit/CoraMark';

/** Admin destinations that live inside this shell. The others open elsewhere. */
export type AdminPage = 'materials' | 'lessons' | 'tutor' | 'enrollment' | 'people';

type NavItem = {
  label: string;
  /** One line under the label, saying what you do there. */
  hint: string;
  to: string;
  icon: IconType;
  page?: AdminPage;
};

type NavSection = { heading: string; items: NavItem[] };

/**
 * Every item points at something CORA already has. Nothing here needs new
 * backend work: Graph builder is the original Neo4j upload-and-graph app at /app, and
 * the Student view items open the student app as this admin.
 */
const SECTIONS: NavSection[] = [
  {
    heading: 'Course',
    items: [
      { label: 'Materials', hint: 'Review and publish', to: '/admin', icon: HiOutlineDocumentCheck, page: 'materials' },
      {
        label: 'Graph builder (advanced)',
        // Opens the original Neo4j LLM Graph Builder, which has its own look.
        hint: 'Upload files · opens the Neo4j tool',
        to: '/app',
        icon: HiOutlineCloudArrowUp,
      },
    ],
  },
  {
    heading: 'Teaching',
    items: [
      {
        label: 'Lessons',
        hint: 'Edit guided lessons',
        to: '/admin/lessons',
        icon: HiOutlineAcademicCap,
        page: 'lessons',
      },
      {
        label: 'Tutor settings',
        hint: 'Ask, lesson and quiz instructions',
        to: '/admin/tutor',
        icon: HiOutlineAdjustmentsHorizontal,
        page: 'tutor',
      },
    ],
  },
  {
    heading: 'People',
    items: [
      {
        label: 'Enrollment & invites',
        hint: 'Who can sign up',
        to: '/admin/enrollment',
        icon: HiOutlineUserPlus,
        page: 'enrollment',
      },
      {
        label: 'People',
        hint: 'Roles, resets, unlocks',
        to: '/admin/users',
        icon: HiOutlineUserGroup,
        page: 'people',
      },
    ],
  },
  {
    heading: 'Student view',
    items: [
      { label: 'Path', hint: 'What students see first', to: '/student', icon: HiOutlineMap },
      { label: 'Ask', hint: 'Chat with sources', to: '/student?view=ask', icon: HiOutlineChatBubbleOvalLeft },
      { label: 'Course graph', hint: 'Concepts and links', to: '/student?view=graph', icon: HiOutlineShare },
    ],
  },
];

const NavLink = ({ item, isCurrent }: { item: NavItem; isCurrent: boolean }) => {
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      aria-current={isCurrent ? 'page' : undefined}
      className={`flex min-h-[44px] items-center gap-3 rounded-[12px] px-3 py-1.5 ${
        isCurrent ? 'bg-red-50 text-red-700' : 'text-slate-700 hover:bg-slate-50'
      }`}
    >
      <Icon className={`h-5 w-5 flex-none ${isCurrent ? 'text-red-600' : 'text-slate-500'}`} aria-hidden='true' />
      <span className='min-w-0'>
        <span className='block text-[14.5px] font-medium'>{item.label}</span>
        <span className='block text-[12px] text-slate-500'>{item.hint}</span>
      </span>
    </Link>
  );
};

type Props = {
  current: AdminPage;
  children: ReactNode;
};

/**
 * Admin chrome: a sidebar on desktop (1024px and up), and the same links as a
 * scrollable strip on smaller screens. Mirrors the student AppShell's sidebar.
 */
const AdminShell = ({ current, children }: Props) => (
  <div className='cora-root box-border min-h-screen bg-stone-50 text-slate-900 lg:flex'>
    <a className='skip-link' href='#main'>
      Skip to content
    </a>
    <aside className='border-b border-red-100 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-[272px] lg:flex-none lg:border-b-0 lg:border-r'>
      <div className='flex h-16 items-center gap-2.5 px-5'>
        <CoraMark />
        <span className='font-display text-[19px] font-bold tracking-tight'>cora</span>
        <span className='rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-red-700'>
          Admin
        </span>
      </div>
      <nav
        aria-label='Admin'
        className='flex gap-4 overflow-x-auto px-3 pb-3 lg:block lg:space-y-5 lg:overflow-visible lg:pb-0'
      >
        {SECTIONS.map(({ heading, items }) => (
          <section key={heading} className='flex-none'>
            <h2 className='px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400'>{heading}</h2>
            <div className='flex gap-1 lg:block lg:space-y-0.5'>
              {items.map((item) => (
                <NavLink key={item.label} item={item} isCurrent={item.page === current} />
              ))}
            </div>
          </section>
        ))}
      </nav>
    </aside>
    <main id='main' tabIndex={-1} className='min-w-0 flex-1 outline-none'>
      {children}
    </main>
  </div>
);

export default AdminShell;
