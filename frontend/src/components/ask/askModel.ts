import type { AgentHistoryTurn } from '../../API/Index';
import type { AskTurn } from './sessionStore';

/*
 * Pure helpers for Ask (DESIGN.md 5.4): reading the chat endpoint's reply,
 * naming errors, and spotting which published concept a question is about.
 * No React here, so every rule is easy to test.
 */

/** A next step the Ask agent suggests under its answer ("Start the Scram quiz"). */
export interface AgentAction {
  type: 'quiz' | 'lesson';
  conceptId: string;
  conceptName: string;
}

/**
 * What one CORA reply turned out to be.
 * `actions` is optional because replies saved in localStorage before the agent existed don't have it.
 */
export type ChatResult =
  | { kind: 'answer'; text: string; sources: string[]; passageCount: number; actions?: AgentAction[] }
  | { kind: 'notInMaterial'; text: string; actions?: AgentAction[] }
  | { kind: 'error'; message: string };

export type ChatFailure = 'error' | 'rateLimited' | 'guestUnavailable';

interface ChatInfo {
  sources?: unknown;
  error?: unknown;
  grounded?: unknown;
  nodedetails?: { chunkdetails?: unknown };
  actions?: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const uniqueStrings = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.trim() !== ''))];
};

const ACTION_TYPES: AgentAction['type'][] = ['quiz', 'lesson'];

const nonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/**
 * info.actions from /learning/agent: `[{type, concept_id, concept_name}]`.
 * Anything malformed is skipped rather than failing the whole answer.
 */
const parseActions = (value: unknown): AgentAction[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item): AgentAction[] => {
    if (!isObject(item) || !ACTION_TYPES.includes(item.type as AgentAction['type'])) {
      return [];
    }
    if (!nonEmptyString(item.concept_id) || !nonEmptyString(item.concept_name)) {
      return [];
    }
    return [{ type: item.type as AgentAction['type'], conceptId: item.concept_id, conceptName: item.concept_name }];
  });
};

/**
 * The /chat_bot (and /learning/agent) body is `{status, message, data: {message, info: {sources, nodedetails, error}}}`.
 * It is external data, so every field is checked before use.
 */
export const parseChatResponse = (body: unknown): ChatResult => {
  if (!isObject(body) || body.status !== 'Success' || !isObject(body.data)) {
    const message = isObject(body) && typeof body.message === 'string' ? body.message : "Couldn't get an answer.";
    return { kind: 'error', message };
  }
  const { message, info } = body.data as { message?: unknown; info?: ChatInfo };
  // The server reports some failures inside a "Success" envelope, with info.error set.
  if (typeof message !== 'string' || !isObject(info) || info.error) {
    return { kind: 'error', message: "Couldn't get an answer." };
  }
  const sources = uniqueStrings(info.sources);
  const actions = parseActions(info.actions);
  // Retrieval always returns its closest passages, even for a question the course
  // never covers, so "sources came back" isn't proof. The server sets
  // info.grounded = false when the model said the material doesn't cover it
  // (backend/src/chat_grounding.py). Older servers don't send the flag.
  // Exception: an agent reply that only starts something ("Quiz me on scrams")
  // has actions but no sources. It did its job, so it is a normal answer.
  const isActionOnly = sources.length === 0 && actions.length > 0;
  if (!isActionOnly && (sources.length === 0 || info.grounded === false)) {
    return { kind: 'notInMaterial', text: message, actions };
  }
  const chunks = isObject(info.nodedetails) ? info.nodedetails.chunkdetails : undefined;
  // No sources means no passages to count, whatever retrieval sent back.
  const hasPassages = sources.length > 0 && Array.isArray(chunks);
  return { kind: 'answer', text: message, sources, passageCount: hasPassages ? chunks.length : 0, actions };
};

/** Turns an axios failure into the state the screen should show. */
export const classifyChatError = (error: unknown): { reason: ChatFailure; message: string } => {
  const response = isObject(error) && isObject(error.response) ? error.response : undefined;
  const data = response && isObject(response.data) ? response.data : {};
  const serverText = [data.detail, data.message].find((text): text is string => typeof text === 'string');
  if (response?.status === 429) {
    return { reason: 'rateLimited', message: serverText ?? "You've reached this hour's question limit." };
  }
  if (response?.status === 503) {
    return { reason: 'guestUnavailable', message: serverText ?? 'Ask is not available for guests right now.' };
  }
  return { reason: 'error', message: "Couldn't reach CORA before the answer finished." };
};

/** How many earlier turns the agent sees. Older context costs tokens and rarely helps. */
const MAX_HISTORY_TURNS = 8;

/**
 * The conversation so far, as the agent wants it: plain text, oldest first,
 * capped at the last 8 turns. Replies still pending or that failed carry no
 * useful text, so they are left out (the learner's question is kept).
 */
export const agentHistory = (turns: AskTurn[] | undefined): AgentHistoryTurn[] => {
  const history = (turns ?? []).flatMap((turn): AgentHistoryTurn[] => {
    if (turn.role === 'user') {
      return [{ role: 'user', text: turn.text }];
    }
    const { reply } = turn;
    if (reply.kind === 'answer' || reply.kind === 'notInMaterial') {
      return [{ role: 'cora', text: reply.text }];
    }
    return [];
  });
  return history.slice(-MAX_HISTORY_TURNS);
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Which published concept does this text name? Whole-word, case-insensitive,
 * and the longest name wins ("Reactor period" beats "Reactor").
 */
export const matchConcept = <T extends { id: string; name: string }>(text: string, concepts: T[]): T | undefined =>
  [...concepts]
    .filter((concept) => concept.name.trim().length > 1)
    .sort((a, b) => b.name.length - a.name.length)
    .find((concept) => new RegExp(`(^|[^\\w])${escapeRegExp(concept.name.trim())}($|[^\\w])`, 'i').test(text));

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * The concept whose name IS the whole text ("Decay heat", "scram!"), if any.
 * Guide me and Quiz me use this as an instant shortcut only. A full question
 * like "what happens when the reactor scrams?" mentions "Reactor" but is about
 * scrams, so it must go to the server's search rather than matchConcept.
 */
export const exactConcept = <T extends { id: string; name: string }>(text: string, concepts: T[]): T | undefined => {
  const wanted = normalise(text);
  return concepts.find((concept) => normalise(concept.name) === wanted);
};

const MAX_TITLE = 60;

/** A session's title is its first question, shortened for the sidebar. */
export const titleFrom = (question: string): string => {
  const text = question.trim().replace(/\s+/g, ' ');
  return text.length <= MAX_TITLE ? text : `${text.slice(0, MAX_TITLE - 1)}…`;
};
