/**
 * /admin/tutor: edit the instructions behind Ask, lessons and quizzes.
 *
 * Each setting is a card with its current text, Save, and Reset to default.
 * The server (backend/src/learning/tutor_settings.py) stores only edits and
 * always adds the grounding rules around them, so no edit here can make CORA
 * answer from outside the published material.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthApiError } from '../../API/authApi';
import {
  listTutorSettings,
  resetTutorSetting,
  saveTutorSetting,
  TutorSetting,
  TutorTools,
} from '../../API/adminTeachingApi';
import { useSession } from '../../context/session';
import AdminShell from '../Admin/AdminShell';

type Load = 'loading' | 'ready' | 'error';
const ADMIN_ROLES = ['admin', 'test_full'];

/** What each key is called on the page, and one line on what it changes. */
export const SETTING_INFO: Record<string, { title: string; hint: string }> = {
  'agent.system_prompt': {
    title: 'Ask tutor instructions',
    hint: 'How the Ask tutor behaves. Grounding in the published material is always added.',
  },
  'agent.tools': {
    title: 'Ask tutor tools',
    hint: 'What the Ask tutor may do. A switched-off tool is never offered to the model.',
  },
  'lesson.instructions': {
    title: 'Guided lesson instructions',
    hint: 'How each lesson is structured. {concept} is replaced by the topic name.',
  },
  'quiz.easy': { title: 'Easy quiz guidance', hint: 'What an Easy question should test.' },
  'quiz.medium': { title: 'Medium quiz guidance', hint: 'What a Medium question should test.' },
  'quiz.hard': { title: 'Hard quiz guidance', hint: 'What a Hard question should test.' },
};

const TOOL_NAMES: Record<string, string> = {
  search_course_material: 'Search the course material',
  start_quiz: 'Offer a quiz',
  start_lesson: 'Offer a guided lesson',
};

const TutorSettingsAdmin = () => {
  const session = useSession();
  const [load, setLoad] = useState<Load>('loading');
  const [settings, setSettings] = useState<TutorSetting[]>([]);

  const refresh = useCallback(async () => {
    try {
      setSettings(await listTutorSettings());
      setLoad('ready');
    } catch {
      setLoad('error');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Replace one card's data after a save or reset, without refetching the rest.
  const replace = (next: TutorSetting) =>
    setSettings((current) => current.map((setting) => (setting.key === next.key ? next : setting)));

  const role = session.user?.role;
  if (role && !ADMIN_ROLES.includes(role)) {
    return (
      <main id='main' className='mx-auto max-w-xl px-6 py-16 font-body text-slate-700'>
        <h1 className='font-display text-[26px] font-bold text-slate-900'>Only admins can change tutor settings.</h1>
        <Link to='/admin' className='btn btn-secondary btn-md mt-6'>
          Back to Materials
        </Link>
      </main>
    );
  }

  return (
    <AdminShell current='tutor'>
      <div className='mx-auto max-w-4xl space-y-6 px-6 py-8 font-body'>
        <div>
          <h1 className='font-display text-[30px] font-bold tracking-tight'>Tutor settings</h1>
          <p className='mt-1 text-[14px] text-slate-500'>
            Changes apply to the next lesson, quiz or Ask message. Lessons and quizzes already made under the old
            instructions are made again the next time a student opens them.
          </p>
        </div>

        {load === 'loading' && <p className='text-slate-500'>Loading settings…</p>}
        {load === 'error' && (
          <div role='alert' className='rounded-[16px] border border-red-200 bg-red-50 p-5 text-red-700'>
            <p className='font-semibold'>Couldn't load tutor settings. The server may be down.</p>
            <button
              type='button'
              className='btn btn-secondary btn-sm mt-3'
              onClick={() => {
                setLoad('loading');
                refresh();
              }}
            >
              Try again
            </button>
          </div>
        )}
        {load === 'ready' &&
          settings.map((setting) => <SettingCard key={setting.key} setting={setting} onSaved={replace} />)}
      </div>
    </AdminShell>
  );
};

type CardProps = { setting: TutorSetting; onSaved: (next: TutorSetting) => void };

const SettingCard = ({ setting, onSaved }: CardProps) => {
  const info = SETTING_INFO[setting.key] ?? { title: setting.key, hint: '' };
  const [draft, setDraft] = useState(setting.value);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ isError: boolean; text: string } | null>(null);

  // When the server sends a new value (after save or reset), show it.
  useEffect(() => setDraft(setting.value), [setting.value]);

  const isChanged = JSON.stringify(draft) !== JSON.stringify(setting.value);

  const run = async (action: () => Promise<TutorSetting>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      onSaved(await action());
      setMessage({ isError: false, text: done });
    } catch (caught) {
      const text = caught instanceof AuthApiError ? caught.message : 'That change failed. Try again.';
      setMessage({ isError: true, text });
    } finally {
      setBusy(false);
    }
  };

  const headingId = `setting-${setting.key.replace('.', '-')}`;
  return (
    <section aria-labelledby={headingId} className='rounded-[16px] border border-slate-200 bg-white p-5'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <h2 id={headingId} className='font-display text-[18px] font-bold'>
            {info.title}
          </h2>
          <p className='text-[13px] text-slate-500'>{info.hint}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
            setting.is_custom ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {setting.is_custom ? 'Edited' : 'Default'}
        </span>
      </div>

      <div className='mt-4'>
        {typeof draft === 'string' ? (
          <textarea
            aria-label={info.title}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={Math.min(16, Math.max(3, draft.split('\n').length + 1))}
            className='box-border w-full rounded-[12px] border border-slate-300 p-3 font-mono text-[13px] leading-relaxed'
          />
        ) : (
          <ToolsEditor tools={draft} onChange={setDraft} />
        )}
      </div>

      <div className='mt-3 flex flex-wrap items-center gap-3'>
        <button
          type='button'
          className='btn btn-primary btn-sm'
          disabled={busy || !isChanged}
          onClick={() => run(() => saveTutorSetting(setting.key, draft), 'Saved.')}
        >
          Save
        </button>
        <button
          type='button'
          className='btn btn-secondary btn-sm'
          disabled={busy || !setting.is_custom}
          onClick={() => run(() => resetTutorSetting(setting.key), 'Back to the default.')}
        >
          Reset to default
        </button>
        {isChanged && (
          <button
            type='button'
            className='text-[13px] text-slate-500 underline'
            onClick={() => setDraft(setting.value)}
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
        {setting.is_custom && setting.updated_by && (
          <p className='ml-auto text-[12px] text-slate-400'>Last edited by {setting.updated_by}</p>
        )}
      </div>
    </section>
  );
};

const ToolsEditor = ({ tools, onChange }: { tools: TutorTools; onChange: (next: TutorTools) => void }) => (
  <ul className='space-y-4'>
    {Object.entries(tools).map(([name, tool]) => {
      const label = TOOL_NAMES[name] ?? name;
      // Each change builds a new object so React sees the update.
      const update = (changes: Partial<typeof tool>) => onChange({ ...tools, [name]: { ...tool, ...changes } });
      return (
        <li key={name} className='rounded-[12px] border border-slate-100 p-3'>
          <label className='flex items-center gap-2 text-[14px] font-semibold'>
            <input
              type='checkbox'
              checked={tool.enabled}
              onChange={(event) => update({ enabled: event.target.checked })}
            />
            {label}
            <code className='text-[12px] font-normal text-slate-400'>{name}</code>
          </label>
          <textarea
            aria-label={`${label} description`}
            value={tool.description}
            disabled={!tool.enabled}
            onChange={(event) => update({ description: event.target.value })}
            rows={3}
            className='mt-2 box-border w-full rounded-[12px] border border-slate-300 p-2 text-[13px] disabled:bg-slate-50 disabled:text-slate-400'
          />
        </li>
      );
    })}
  </ul>
);

export default TutorSettingsAdmin;
