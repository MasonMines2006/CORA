/**
 * /admin/lessons: rewrite the guided lesson students get for any concept.
 *
 * Pick a concept, edit its three steps and quick check, and Save. Students get
 * the saved version from then on, and it is never regenerated over. "Revert to
 * generated" deletes the edit so the concept goes back to the AI lesson.
 * Server side: backend/src/learning/lesson_overrides_router.py.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthApiError } from '../../API/authApi';
import {
  EditorConcept,
  EditorLesson,
  getEditorLesson,
  LessonEdit,
  listEditableLessons,
  revertEditorLesson,
  saveEditorLesson,
} from '../../API/adminTeachingApi';
import { useSession } from '../../context/session';
import AdminShell from '../Admin/AdminShell';

type Load = 'loading' | 'ready' | 'error';
const ADMIN_ROLES = ['admin', 'test_full'];
const STEP_KEYS = ['core_idea', 'how_it_works', 'application'] as const;

const errorText = (caught: unknown) =>
  (caught instanceof AuthApiError ? caught.message : 'That failed. Check your connection and try again.');

const LessonsAdmin = () => {
  const session = useSession();
  const [load, setLoad] = useState<Load>('loading');
  const [concepts, setConcepts] = useState<EditorConcept[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const refreshList = useCallback(async () => {
    try {
      setConcepts(await listEditableLessons());
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, []);

  useEffect(() => {
    refreshList();
  }, [refreshList]);

  const role = session.user?.role;
  if (role && !ADMIN_ROLES.includes(role)) {
    return (
      <main id='main' className='mx-auto max-w-xl px-6 py-16 font-body text-slate-700'>
        <h1 className='font-display text-[26px] font-bold text-slate-900'>Only admins can edit lessons.</h1>
        <Link to='/admin' className='btn btn-secondary btn-md mt-6'>
          Back to Materials
        </Link>
      </main>
    );
  }

  return (
    <AdminShell current='lessons'>
      <div className='mx-auto max-w-6xl space-y-6 px-6 py-8 font-body'>
        <div>
          <h1 className='font-display text-[30px] font-bold tracking-tight'>Lessons</h1>
          <p className='mt-1 text-[14px] text-slate-500'>
            Edit the guided lesson for any concept. Students get your version from then on, and CORA never writes over
            it.
          </p>
        </div>

        {load === 'loading' && <p className='text-slate-500'>Loading concepts…</p>}
        {load === 'error' && (
          <div role='alert' className='rounded-[16px] border border-red-200 bg-red-50 p-5 text-red-700'>
            <p className='font-semibold'>Couldn't load concepts. The server may be down.</p>
            <button
              type='button'
              className='btn btn-secondary btn-sm mt-3'
              onClick={() => {
                setLoad('loading');
                refreshList();
              }}
            >
              Try again
            </button>
          </div>
        )}
        {load === 'ready' && (
          <div className='grid gap-6 lg:grid-cols-[280px_1fr]'>
            <ConceptList concepts={concepts} selectedId={selectedId} onSelect={setSelectedId} />
            {selectedId ? (
              // key: a new concept starts a fresh editor instead of reusing the old draft.
              <LessonEditor key={selectedId} conceptId={selectedId} onChanged={refreshList} />
            ) : (
              <p className='rounded-[16px] border border-dashed border-slate-300 p-8 text-center text-slate-500'>
                Choose a concept to see its lesson.
              </p>
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
};

type ListProps = { concepts: EditorConcept[]; selectedId: string | null; onSelect: (id: string) => void };

const ConceptList = ({ concepts, selectedId, onSelect }: ListProps) => (
  <nav
    aria-label='Concepts'
    className='rounded-[16px] border border-slate-200 bg-white p-2 lg:max-h-[75vh] lg:overflow-y-auto'
  >
    {concepts.length === 0 && <p className='p-3 text-[14px] text-slate-500'>No published concepts yet.</p>}
    <ul className='space-y-0.5'>
      {concepts.map(({ concept, is_edited }) => (
        <li key={concept.id}>
          <button
            type='button'
            aria-current={concept.id === selectedId ? 'true' : undefined}
            onClick={() => onSelect(concept.id)}
            className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[14px] ${
              concept.id === selectedId ? 'bg-red-50 text-red-700' : 'hover:bg-slate-50'
            }`}
          >
            <span className='min-w-0 truncate'>{concept.name}</span>
            {is_edited && (
              <span className='flex-none rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700'>
                Edited
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  </nav>
);

type EditorProps = { conceptId: string; onChanged: () => void };

const LessonEditor = ({ conceptId, onChanged }: EditorProps) => {
  const [lesson, setLesson] = useState<EditorLesson | null>(null);
  const [draft, setDraft] = useState<LessonEdit | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ isError: boolean; text: string } | null>(null);

  const show = (next: EditorLesson) => {
    setLesson(next);
    setDraft(next.lesson);
  };

  useEffect(() => {
    let isCurrent = true; // ignore a slow response for a concept we've moved away from
    getEditorLesson(conceptId)
      .then((next) => isCurrent && show(next))
      .catch((caught) => isCurrent && setLoadError(errorText(caught)));
    return () => {
      isCurrent = false;
    };
  }, [conceptId]);

  if (loadError) {
    return (
      <p role='alert' className='rounded-[16px] border border-red-200 bg-red-50 p-5 text-red-700'>
        {loadError}
      </p>
    );
  }
  if (!lesson || !draft) {
    // The first open of a concept may generate its lesson, which takes a while.
    return <p className='text-slate-500'>Loading the lesson… (up to a minute if it hasn't been made yet)</p>;
  }

  const run = async (action: () => Promise<EditorLesson>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      show(await action());
      setMessage({ isError: false, text: done });
      onChanged();
    } catch (caught) {
      setMessage({ isError: true, text: errorText(caught) });
    } finally {
      setBusy(false);
    }
  };

  const isChanged = JSON.stringify(draft) !== JSON.stringify(lesson.lesson);
  const setStep = (key: (typeof STEP_KEYS)[number], content: string) => setDraft({ ...draft, [key]: content });
  const setTitle = (key: (typeof STEP_KEYS)[number], title: string) =>
    setDraft({ ...draft, titles: { ...draft.titles, [key]: title } });
  const setCheck = (changes: Partial<LessonEdit['quick_check']>) =>
    setDraft({ ...draft, quick_check: { ...draft.quick_check, ...changes } });
  const setOption = (index: number, text: string) =>
    setCheck({ options: draft.quick_check.options.map((option, i) => (i === index ? text : option)) });

  return (
    <section aria-labelledby='lesson-heading' className='space-y-5 rounded-[16px] border border-slate-200 bg-white p-5'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 id='lesson-heading' className='font-display text-[22px] font-bold'>
          {lesson.concept.name}
        </h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
            lesson.is_edited ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {lesson.is_edited ? `Edited${lesson.updated_by ? ` by ${lesson.updated_by}` : ''}` : 'AI generated'}
        </span>
      </div>

      {STEP_KEYS.map((key, index) => (
        <div key={key}>
          <label className='block text-[12px] font-semibold uppercase tracking-wider text-slate-500'>
            Step {index + 1} title
            <input
              value={draft.titles[key]}
              onChange={(event) => setTitle(key, event.target.value)}
              className='mt-1 box-border block w-full rounded-[10px] border border-slate-300 px-3 py-2 text-[15px] font-semibold normal-case tracking-normal text-slate-900'
            />
          </label>
          <textarea
            aria-label={`Step ${index + 1} text`}
            value={draft[key]}
            onChange={(event) => setStep(key, event.target.value)}
            rows={6}
            className='mt-2 box-border w-full rounded-[12px] border border-slate-300 p-3 text-[14px] leading-relaxed'
          />
        </div>
      ))}

      <fieldset className='space-y-3 rounded-[12px] border border-slate-200 p-4'>
        <legend className='px-1 text-[12px] font-semibold uppercase tracking-wider text-slate-500'>Quick check</legend>
        <label className='block text-[13px] font-medium'>
          Question
          <textarea
            value={draft.quick_check.question}
            onChange={(event) => setCheck({ question: event.target.value })}
            rows={2}
            className='mt-1 box-border w-full rounded-[10px] border border-slate-300 p-2 text-[14px]'
          />
        </label>
        {draft.quick_check.options.map((option, index) => (
          <div key={index} className='flex items-center gap-2'>
            <input
              type='radio'
              name='correct-option'
              aria-label={`Option ${index + 1} is correct`}
              checked={draft.quick_check.answer_index === index}
              onChange={() => setCheck({ answer_index: index })}
            />
            <input
              aria-label={`Option ${index + 1}`}
              value={option}
              onChange={(event) => setOption(index, event.target.value)}
              className='box-border min-w-0 flex-1 rounded-[10px] border border-slate-300 px-3 py-1.5 text-[14px]'
            />
          </div>
        ))}
        <p className='text-[12px] text-slate-500'>Select the correct option. All four must be different.</p>
        <label className='block text-[13px] font-medium'>
          Explanation
          <textarea
            value={draft.quick_check.explanation}
            onChange={(event) => setCheck({ explanation: event.target.value })}
            rows={2}
            className='mt-1 box-border w-full rounded-[10px] border border-slate-300 p-2 text-[14px]'
          />
        </label>
      </fieldset>

      {lesson.sources.length > 0 && (
        <p className='text-[12px] text-slate-500'>Sources shown to students: {lesson.sources.join(', ')}</p>
      )}

      <div className='flex flex-wrap items-center gap-3'>
        <button
          type='button'
          className='btn btn-primary btn-sm'
          disabled={busy || !isChanged}
          onClick={() => run(() => saveEditorLesson(conceptId, draft), 'Saved. Students now get this version.')}
        >
          Save lesson
        </button>
        <button
          type='button'
          className='btn btn-secondary btn-sm'
          disabled={busy || !lesson.is_edited}
          onClick={() => run(() => revertEditorLesson(conceptId), 'Reverted. Students get the AI lesson again.')}
        >
          Revert to generated
        </button>
        {isChanged && (
          <button
            type='button'
            className='text-[13px] text-slate-500 underline'
            onClick={() => setDraft(lesson.lesson)}
          >
            Discard changes
          </button>
        )}
        {message && (
          <p
            role={message.isError ? 'alert' : 'status'}
            className={`text-[13px] ${message.isError ? 'text-red-700' : 'text-emerald-700'}`}
          >
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
};

export default LessonsAdmin;
