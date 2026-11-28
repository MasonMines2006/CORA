import { useCallback } from 'react';
import { AgentHistoryTurn, askAgent } from '../../API/Index';
import { chatBotAPI } from '../../services/QnaAPI';
import { chatModeLables } from '../../utils/Constants';
import { agentHistory, ChatResult, classifyChatError, parseChatResponse, titleFrom } from './askModel';
import { AskTurn, CoraReply, newSessionId, StoredSession } from './sessionStore';

interface Store {
  upsert: (session: StoredSession) => void;
  update: (id: string, change: (session: StoredSession) => StoredSession) => void;
}

const turnId = () => `t-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const setReply = (turns: AskTurn[] = [], coraId: string, reply: CoraReply): AskTurn[] =>
  turns.map((turn) => (turn.id === coraId && turn.role === 'cora' ? { ...turn, reply } : turn));

const isRateLimited = (error: unknown) => classifyChatError(error).reason === 'rateLimited';

/** The classic /chat_bot call. Learners always get the server's published-only vector mode. */
const askClassicChat = (question: string, sessionId: string): Promise<ChatResult> =>
  chatBotAPI(question, sessionId, '', chatModeLables.vector, []).then(({ response }) =>
    parseChatResponse(response.data)
  );

/**
 * Ask the agent first; if it can't answer (not deployed yet, crashed, timed
 * out), quietly ask the classic /chat_bot instead so Ask never breaks.
 * The one exception is the hourly limit (429): asking again elsewhere would
 * dodge the limit, so that error is passed on to be shown.
 */
const askWithFallback = (question: string, sessionId: string, history: AgentHistoryTurn[]): Promise<ChatResult> =>
  askAgent(question, history)
    .then((response) => parseChatResponse(response.data))
    .catch((error: unknown) => {
      if (isRateLimited(error)) {
        throw error;
      }
      return askClassicChat(question, sessionId);
    });

/**
 * Sending a question: write it into the session first (so it shows at once and
 * survives leaving the page), then ask the server and write the reply into the
 * same turn.
 */
export const useAskRequest = (store: Store, onArrived: (coraTurnId: string) => void) => {
  const request = useCallback(
    (sessionId: string, coraId: string, question: string, history: AgentHistoryTurn[]) => {
      askWithFallback(question, sessionId, history)
        .catch((error: unknown): CoraReply => ({ kind: 'failed', ...classifyChatError(error) }))
        .then((reply) => {
          store.update(sessionId, (session) => ({ ...session, turns: setReply(session.turns, coraId, reply) }));
          onArrived(coraId);
        });
    },
    [store, onArrived]
  );

  /** Ask a new question. Creates the session if there isn't one yet; returns its id. */
  const send = useCallback(
    (question: string, session: StoredSession | undefined, conceptId?: string): string => {
      const sessionId = session?.id ?? newSessionId();
      if (!session) {
        store.upsert({
          id: sessionId,
          mode: 'ask',
          title: titleFrom(question),
          conceptId,
          updatedAt: Date.now(),
          turns: [],
        });
      }
      const coraId = turnId();
      const newTurns: AskTurn[] = [
        { id: turnId(), role: 'user', text: question },
        { id: coraId, role: 'cora', question, reply: { kind: 'pending' } },
      ];
      store.update(sessionId, (current) => ({
        ...current,
        updatedAt: Date.now(),
        turns: [...(current.turns ?? []), ...newTurns],
      }));
      // History is the conversation before this question, so read it before adding the new turns.
      request(sessionId, coraId, question, agentHistory(session?.turns));
      return sessionId;
    },
    [store, request]
  );

  /**
   * Try a failed reply again, in place. Any partial work (the question) is kept.
   * `history` is the conversation before this question (see AskView).
   */
  const retry = useCallback(
    (sessionId: string, coraId: string, question: string, history: AgentHistoryTurn[] = []) => {
      store.update(sessionId, (session) => ({
        ...session,
        turns: setReply(session.turns, coraId, { kind: 'pending' }),
      }));
      request(sessionId, coraId, question, history);
    },
    [store, request]
  );

  return { send, retry };
};
