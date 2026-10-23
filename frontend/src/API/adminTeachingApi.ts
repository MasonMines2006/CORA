/**
 * Admin calls for the Teaching pages:
 * - Tutor settings (backend/src/learning/tutor_settings_router.py)
 * - Lessons editor (backend/src/learning/lesson_overrides_router.py)
 *
 * Both live under /admin, so the legacy FormData interceptor leaves them alone
 * (CORA_JSON_PREFIXES in ./Index.ts). Failures arrive as AuthApiError with the
 * server's own message, the same as the People page.
 */
import api from './Index';
import { call } from './authApi';

// --- Tutor settings ------------------------------------------------------------

export type TutorTool = { enabled: boolean; description: string };
export type TutorTools = Record<string, TutorTool>;

/** One setting. `value` is text for every key except agent.tools. */
export interface TutorSetting {
  key: string;
  default: string | TutorTools;
  value: string | TutorTools;
  is_custom: boolean;
  updated_by: string | null;
  updated_at: string | null;
}

export const listTutorSettings = async () =>
  (await call<{ settings: TutorSetting[] }>(api.get('/admin/tutor'))).settings;

export const saveTutorSetting = (key: string, value: string | TutorTools) =>
  call<TutorSetting>(api.put(`/admin/tutor/${encodeURIComponent(key)}`, { value }));

export const resetTutorSetting = (key: string) =>
  call<TutorSetting>(api.delete(`/admin/tutor/${encodeURIComponent(key)}`));

// --- Lessons editor ------------------------------------------------------------

export interface EditorConceptInfo {
  id: string;
  name: string;
}

export interface QuickCheck {
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface LessonTitles {
  core_idea: string;
  how_it_works: string;
  application: string;
}

/** The parts of a lesson an admin can change. */
export interface LessonEdit {
  core_idea: string;
  how_it_works: string;
  application: string;
  quick_check: QuickCheck;
  titles: LessonTitles;
}

export interface EditorConcept {
  concept: EditorConceptInfo;
  is_edited: boolean;
  updated_by: string | null;
  updated_at: string | null;
}

export interface EditorLesson extends EditorConcept {
  lesson: LessonEdit;
  sources: string[];
}

// Concept ids can contain slashes; the backend route accepts them as a path.
const lessonPath = (conceptId: string) => `/admin/lessons/${conceptId.split('/').map(encodeURIComponent).join('/')}`;

export const listEditableLessons = async () =>
  (await call<{ concepts: EditorConcept[] }>(api.get('/admin/lessons'))).concepts;

export const getEditorLesson = (conceptId: string) => call<EditorLesson>(api.get(lessonPath(conceptId)));

export const saveEditorLesson = (conceptId: string, edit: LessonEdit) =>
  call<EditorLesson>(api.put(lessonPath(conceptId), edit));

export const revertEditorLesson = (conceptId: string) => call<EditorLesson>(api.delete(lessonPath(conceptId)));
