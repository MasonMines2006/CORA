import axios from 'axios';
import { url } from '../utils/Utils';
import { UserCredentials } from '../types';
import { getOrCreateGuestId } from '../utils/guestSession';

const api = axios.create({
  baseURL: url(),
  data: {},
});

// --- Auth0 token attachment ---
// The backend now requires a bearer token on protected routes. This module has
// no access to React/Auth0 hooks directly, so a component mounted once near the
// app root (AuthTokenBridge in Auth.tsx) hands us a getter for the current token.
type TokenGetter = () => Promise<string | undefined>;
let getAuthToken: TokenGetter | null = null;

export const setAuthTokenGetter = (getter: TokenGetter | null) => {
  getAuthToken = getter;
};

api.interceptors.request.use(async (config) => {
  let hasBearerToken = false;
  if (getAuthToken) {
    try {
      const token = await getAuthToken();
      if (token) {
        config.headers = config.headers ?? {};
        config.headers.Authorization = `Bearer ${token}`;
        hasBearerToken = true;
      }
    } catch {
      // Not authenticated (e.g. public landing page, or VITE_SKIP_AUTH mode) -
      // proceed without a token; the backend will 401 if the route needs one.
    }
  }
  if (!hasBearerToken) {
    const guestId = getOrCreateGuestId();
    if (guestId) {
      config.headers = config.headers ?? {};
      config.headers['X-Guest-Id'] = guestId;
    }
  }
  return config;
});

// Store credentials globally for the interceptor
let globalCredentials: UserCredentials | null = null;
let credentialsInterceptorId: number | null = null;

/** URL prefixes of CORA's JSON routes, which the credentials interceptor must leave alone. */
const CORA_JSON_PREFIXES = ['/learning', '/admin', '/auth', '/public'];

export const createDefaultFormData = (userCredentials: UserCredentials) => {
  // Store credentials for interceptor use
  globalCredentials = { ...userCredentials };

  // Eject only the previous credentials interceptor (not the auth one above)
  if (credentialsInterceptorId !== null) {
    api.interceptors.request.eject(credentialsInterceptorId);
  }

  // Add interceptor to automatically inject credentials into all requests
  credentialsInterceptorId = api.interceptors.request.use(
    (config) => {
      // CORA's own routes (learning, admin, sign-in) take typed JSON bodies and
      // read Neo4j settings on the server. Only the legacy workspace routes want
      // credential FormData. Missing /admin and /auth here meant one visit to
      // /app broke the enrollment switch with a 422 until the page was reloaded.
      if (CORA_JSON_PREFIXES.some((prefix) => config.url?.startsWith(prefix))) {
        return config;
      }
      if (globalCredentials && config.data instanceof FormData) {
        // Add credentials to FormData if not already present
        if (globalCredentials.uri && !config.data.has('uri')) {
          config.data.append('uri', globalCredentials.uri);
        }
        if (globalCredentials.database && !config.data.has('database')) {
          config.data.append('database', globalCredentials.database);
        }
        if (globalCredentials.userName && !config.data.has('userName')) {
          config.data.append('userName', globalCredentials.userName);
        }
        if (globalCredentials.password && !config.data.has('password')) {
          config.data.append('password', globalCredentials.password);
        }
        if (globalCredentials.email && !config.data.has('email')) {
          config.data.append('email', globalCredentials.email);
        }
      } else if (globalCredentials && !(config.data instanceof FormData)) {
        // Convert plain object to FormData and add credentials
        const formData = new FormData();

        // Add credentials first
        if (globalCredentials.uri) {
          formData.append('uri', globalCredentials.uri);
        }
        if (globalCredentials.database) {
          formData.append('database', globalCredentials.database);
        }
        if (globalCredentials.userName) {
          formData.append('userName', globalCredentials.userName);
        }
        if (globalCredentials.password) {
          formData.append('password', globalCredentials.password);
        }
        if (globalCredentials.email) {
          formData.append('email', globalCredentials.email);
        }

        // Add other data fields
        for (const [key, value] of Object.entries(config.data || {})) {
          formData.append(key, value as any);
        }

        config.data = formData;
      }

      return config;
    },
    (error) => {
      return Promise.reject(error);
    }
  );

  // Return a FormData with credentials for direct use if needed
  return createCredentialsFormData(userCredentials);
};

export const createCredentialsFormData = (userCredentials: UserCredentials): FormData => {
  const formData = new FormData();
  if (userCredentials?.uri) {
    formData.append('uri', userCredentials.uri);
  }
  if (userCredentials?.database) {
    formData.append('database', userCredentials.database);
  }
  if (userCredentials?.userName) {
    formData.append('userName', userCredentials.userName);
  }
  if (userCredentials?.password) {
    formData.append('password', userCredentials.password);
  }
  if (userCredentials?.email) {
    formData.append('email', userCredentials.email);
  }
  return formData;
};

export type LearningDifficulty = 'easy' | 'medium' | 'hard';

export interface LearningConcept {
  id: string;
  name: string;
  chunk_count: number;
  document_count: number;
  connectivity: number;
  sources: string[];
}

export interface LearningMastery {
  concept_id: string;
  attempts: number;
  correct: number;
  score: number;
  difficulty: LearningDifficulty;
}

export interface LearningConceptProgress {
  concept: LearningConcept;
  mastery: LearningMastery;
}

export interface LearningRecommendation extends LearningConceptProgress {
  reason: string;
}

export interface LearningLastLesson {
  concept_id: string;
  concept_name: string;
  beat_index: number;
  beat_count: number;
  updated_at: string;
}

export interface LearningDashboard {
  total_concepts: number;
  started_concepts: number;
  mastered_concepts: number;
  average_mastery: number;
  recommended: LearningRecommendation | null;
  concepts: LearningConceptProgress[];
  /** Cards waiting in spaced review. Optional until every backend serves it. */
  review?: { due_count: number; new_count: number };
  /** The lesson the learner most recently moved through, for "Pick up where you left off". */
  last_lesson?: LearningLastLesson | null;
  /**
   * Whole-course counts over published material, counted by the server.
   * `concepts` only ever holds a ranked sample, so never total it up yourself.
   */
  course: LearningCourseStats;
}

export interface LearningCourseStats {
  documents: number;
  /** Distinct passages: one that mentions three concepts counts once. */
  passages: number;
  concepts: number;
}

export interface LearningSourcePassage {
  id: string;
  source: string;
  text: string;
}

export interface LearningSources {
  concept: LearningConcept;
  passages: LearningSourcePassage[];
}

export interface LearningNetworkNode {
  id: string;
  name: string;
  labels: string[];
  /** Passage count. The course map sizes each node by this. */
  chunk_count: number;
  document_count: number;
  /** Source filenames, used by the document filter. */
  sources: string[];
  /** Always present, including "not started" — the map colours by it. */
  mastery: LearningMastery | null;
}

export interface LearningNetworkRelationship {
  id: string;
  from_id: string;
  to_id: string;
  type: string;
}

export interface LearningNetwork {
  nodes: LearningNetworkNode[];
  relationships: LearningNetworkRelationship[];
}

export interface LessonBeat {
  key: 'core_idea' | 'how_it_works' | 'application' | 'quick_check';
  title: string;
  content: string;
}

export interface QuickCheck {
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface LearningLesson {
  concept: LearningConcept;
  beats: LessonBeat[];
  quick_check: QuickCheck;
  sources: string[];
  cached: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface LearningQuiz {
  quiz_id: string;
  concept: LearningConcept;
  difficulty: LearningDifficulty;
  mastery: LearningMastery;
  questions: QuizQuestion[];
  sources: string[];
  cached: boolean;
}

export interface GradedQuestion {
  id: string;
  selected_index: number;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
}

export interface QuizGrade {
  quiz_id: string;
  correct: number;
  total: number;
  results: GradedQuestion[];
  mastery: LearningMastery;
}

/** One earlier turn of an Ask session, as sent to the agent. */
export interface AgentHistoryTurn {
  role: 'user' | 'cora';
  text: string;
}

/**
 * Ask the tool-calling agent. It replies in the same envelope as /chat_bot
 * (`{status, message, data: {message, info}}`), so askModel's parser reads both.
 * This is a /learning route, so the credentials interceptor leaves the JSON body alone.
 */
export const askAgent = (question: string, history: AgentHistoryTurn[]) =>
  api.post<unknown>('/learning/agent', { question, history });

export const getLearningConcepts = async (signal?: AbortSignal): Promise<LearningConcept[]> => {
  const response = await api.get<LearningConcept[]>('/learning/concepts', { signal });
  return response.data;
};

/**
 * Concepts for any free-text question, best first: vector search over published
 * passages, then the concepts those passages mention (backend resolve_concepts).
 */
export const resolveConceptText = async (text: string): Promise<{ id: string; name: string }[]> => {
  const response = await api.get<{ id: string; name: string }[]>('/learning/concepts/resolve', {
    params: { q: text.slice(0, 300) },
  });
  return response.data;
};

export const getLearningDashboard = async (signal?: AbortSignal): Promise<LearningDashboard> => {
  const response = await api.get<LearningDashboard>('/learning/dashboard', { signal });
  return response.data;
};

export const getLearningSources = async (conceptId: string, signal?: AbortSignal): Promise<LearningSources> => {
  const response = await api.get<LearningSources>(`/learning/sources/${encodeURIComponent(conceptId)}`, { signal });
  return response.data;
};

export const getLearningNetwork = async (signal?: AbortSignal): Promise<LearningNetwork> => {
  const response = await api.get<LearningNetwork>('/learning/network', { signal });
  return response.data;
};

export const getLearningMastery = async (conceptId: string, signal?: AbortSignal): Promise<LearningMastery> => {
  const response = await api.get<LearningMastery>(`/learning/mastery/${encodeURIComponent(conceptId)}`, { signal });
  return response.data;
};

export const getLearningLesson = async (conceptId: string, signal?: AbortSignal): Promise<LearningLesson> => {
  const response = await api.get<LearningLesson>(`/learning/lesson/${encodeURIComponent(conceptId)}`, { signal });
  return response.data;
};

export const generateLearningQuiz = async (conceptId: string, questionCount = 3): Promise<LearningQuiz> => {
  const response = await api.post<LearningQuiz>(
    '/learning/quiz/generate',
    { concept_id: conceptId, question_count: questionCount },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return response.data;
};

export const gradeLearningQuiz = async (quizId: string, answers: number[]): Promise<QuizGrade> => {
  const response = await api.post<QuizGrade>(
    '/learning/quiz/grade',
    { quiz_id: quizId, answers },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return response.data;
};

/* ----------------------------- Concept hub ----------------------------- */

export interface ConceptNeighbour {
  id: string;
  name: string;
  labels: string[];
  chunk_count: number;
  /** Relationship type between the two concepts, e.g. RELATED_TO. */
  relationship: string;
  /** Which way the relationship points, relative to the centre concept. */
  direction: 'out' | 'in';
  /** Passages that mention both concepts. */
  shared_passages: number;
  /** Null when the learner has never practised this neighbour. */
  mastery: LearningMastery | null;
}

export interface ConceptNeighbourhood {
  concept: LearningConcept;
  /** Every eligible neighbour, not just the ones returned. */
  linked_count: number;
  neighbours: ConceptNeighbour[];
}

export const getConceptNeighbourhood = async (
  conceptId: string,
  limit = 8,
  signal?: AbortSignal
): Promise<ConceptNeighbourhood> => {
  const response = await api.get<ConceptNeighbourhood>(
    `/learning/concepts/${encodeURIComponent(conceptId)}/neighbourhood`,
    { params: { limit }, signal }
  );
  return response.data;
};

export interface ConceptSuggestion {
  concept: LearningConcept;
  because_of: { id: string; name: string };
  relationship: string;
  shared_passages: number;
  reason: string;
}

export const getConceptSuggestions = async (limit = 3, signal?: AbortSignal): Promise<ConceptSuggestion[]> => {
  const response = await api.get<{ suggestions: ConceptSuggestion[] }>('/learning/suggestions', {
    params: { limit },
    signal,
  });
  return response.data.suggestions;
};

/** Saves how far through a lesson the learner got, so Home can offer "Resume". */
export const saveLessonProgress = async (conceptId: string, beatIndex: number, beatCount: number): Promise<void> => {
  await api.put(
    `/learning/lesson/${encodeURIComponent(conceptId)}/progress`,
    { beat_index: beatIndex, beat_count: beatCount },
    { headers: { 'Content-Type': 'application/json' } }
  );
};

/* ---------------------------- Spaced review ---------------------------- */

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

export interface ReviewCard {
  card_id: string;
  concept_id: string;
  concept_name: string;
  prompt: string;
  answer: string;
  source: string;
  state: 'new' | 'learning' | 'review';
  last_reviewed_at: string | null;
  due_at: string | null;
  /** Seconds until the card would come back, for each grade. Printed under the buttons. */
  intervals: Record<ReviewGrade, number>;
}

export interface ReviewQueue {
  due_count: number;
  new_count: number;
  cards: ReviewCard[];
}

export interface ReviewGradeResult {
  card_id: string;
  due_at: string;
  interval_seconds: number;
  state: ReviewCard['state'];
}

export const getReviewQueue = async (conceptId?: string, signal?: AbortSignal): Promise<ReviewQueue> => {
  const response = await api.get<ReviewQueue>('/learning/review/queue', {
    params: conceptId ? { concept_id: conceptId } : {},
    signal,
  });
  return response.data;
};

export const gradeReviewCard = async (cardId: string, grade: ReviewGrade): Promise<ReviewGradeResult> => {
  const response = await api.post<ReviewGradeResult>(
    '/learning/review/grade',
    { card_id: cardId, grade },
    { headers: { 'Content-Type': 'application/json' } }
  );
  return response.data;
};

/** One published course document, as listed on the student Resources page. */
export interface ResourceDocument {
  /** The uploaded file's name, e.g. "Lab#5 - Control Rod Calibration.pdf". Also its id. */
  file_name: string;
  passage_count: number;
  concept_count: number;
  /** True when the original uploaded file (the real PDF) is on the server, so it can be shown. */
  has_file: boolean;
}

export interface ResourcePassage {
  /** Position in the document, starting at 0. */
  index: number;
  text: string;
}

/** One page of a document's passages, in document order. */
export interface ResourcePassagePage {
  file_name: string;
  /** How many passages the whole document has, so the reader knows whether to offer "Load more". */
  total: number;
  passages: ResourcePassage[];
}

/** Every published document, sorted by name. */
export const getResources = async (signal?: AbortSignal): Promise<ResourceDocument[]> => {
  const response = await api.get<ResourceDocument[]>('/learning/resources', { signal });
  return response.data;
};

/**
 * A slice of one document's passages. The file name goes in the query string
 * (axios encodes it), because names contain "#", spaces and slashes.
 * Answers 404 when the document is not published.
 */
export const getResourcePassages = async (
  fileName: string,
  offset: number,
  limit: number,
  signal?: AbortSignal
): Promise<ResourcePassagePage> => {
  const response = await api.get<ResourcePassagePage>('/learning/resources/passages', {
    params: { file_name: fileName, offset, limit },
    signal,
  });
  return response.data;
};

/**
 * The original uploaded file (e.g. the PDF) of one published document, as a Blob.
 *
 * Why not just put the URL in an <iframe src>? An iframe cannot send our
 * Authorization / X-Guest-Id headers, so the server would answer 401. Fetching
 * through `api` adds them; the caller then turns the Blob into an object URL
 * (URL.createObjectURL) for the iframe, and must revoke it when done.
 * Answers 404 when the document is not published or its file is missing.
 */
export const getResourceFile = async (fileName: string, signal?: AbortSignal): Promise<Blob> => {
  const response = await api.get<Blob>('/learning/resources/file', {
    params: { file_name: fileName },
    responseType: 'blob',
    signal,
  });
  return response.data;
};

export default api;
