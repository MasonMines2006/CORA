import { describe, expect, it } from 'vitest';
import { agentHistory, classifyChatError, matchConcept, parseChatResponse, titleFrom } from './askModel';
import { AskTurn } from './sessionStore';

const success = (message: string, sources: string[], chunks = 0, error?: string) => ({
  status: 'Success',
  data: {
    message,
    info: {
      sources,
      nodedetails: { chunkdetails: Array.from({ length: chunks }, (_, index) => ({ id: `c${index}`, score: 0.9 })) },
      ...(error ? { error } : {}),
    },
  },
});

describe('parseChatResponse', () => {
  it('reads a grounded answer with its sources and passage count', () => {
    expect(parseChatResponse(success('Decay heat is…', ['NE235_L11.pdf', 'RTM.pdf'], 3))).toEqual({
      kind: 'answer',
      text: 'Decay heat is…',
      sources: ['NE235_L11.pdf', 'RTM.pdf'],
      passageCount: 3,
      actions: [],
    });
  });

  it('treats an answer with no published source as "not in the material"', () => {
    expect(parseChatResponse(success("I couldn't find any relevant documents.", [])).kind).toBe('notInMaterial');
  });

  it('trusts the server when it says the answer is not grounded, even if passages came back', () => {
    // The 2026-10-19 bug: 3 loosely related passages, a "no information" reply,
    // and a "Grounded in 3 published passages" badge on top of it.
    const body = success("The published material doesn't cover decay heat.", ['Theory Manual.pdf'], 3);
    (body.data.info as Record<string, unknown>).grounded = false;

    expect(parseChatResponse(body)).toEqual({
      kind: 'notInMaterial',
      text: "The published material doesn't cover decay heat.",
      actions: [],
    });
  });

  it('keeps a grounded answer when the server says it is grounded', () => {
    const body = success('Decay heat is…', ['RTM.pdf'], 2);
    (body.data.info as Record<string, unknown>).grounded = true;

    expect(parseChatResponse(body).kind).toBe('answer');
  });

  it('treats a server-side failure as an error, even inside a "Success" envelope', () => {
    expect(parseChatResponse({ status: 'Failed', message: 'Unable to get chat response' })).toEqual({
      kind: 'error',
      message: 'Unable to get chat response',
    });
    expect(parseChatResponse(success('Something went wrong', [], 0, 'RuntimeError')).kind).toBe('error');
  });

  it('never trusts a malformed body', () => {
    expect(parseChatResponse(undefined).kind).toBe('error');
    expect(parseChatResponse({ status: 'Success', data: { info: {} } }).kind).toBe('error');
  });

  it('counts each source once, ignoring blanks', () => {
    const result = parseChatResponse(success('ok', ['A.pdf', 'A.pdf', '', 'B.pdf'], 1));
    expect(result.kind === 'answer' && result.sources).toEqual(['A.pdf', 'B.pdf']);
  });
});

describe('parseChatResponse actions', () => {
  const withActions = (actions: unknown, sources = ['RTM.pdf']) => {
    const body = success('A scram is a rapid shutdown.', sources, 1);
    (body.data.info as Record<string, unknown>).actions = actions;
    return body;
  };

  it('reads quiz and lesson actions the agent suggests', () => {
    const result = parseChatResponse(
      withActions([
        { type: 'quiz', concept_id: 'Scram', concept_name: 'Scram' },
        { type: 'lesson', concept_id: 'decay', concept_name: 'Decay heat' },
      ])
    );
    expect(result.kind === 'answer' && result.actions).toEqual([
      { type: 'quiz', conceptId: 'Scram', conceptName: 'Scram' },
      { type: 'lesson', conceptId: 'decay', conceptName: 'Decay heat' },
    ]);
  });

  it('ignores malformed actions and keeps the good ones', () => {
    const result = parseChatResponse(
      withActions([
        null,
        'quiz',
        { type: 'explode', concept_id: 'x', concept_name: 'X' },
        { type: 'quiz', concept_id: '', concept_name: 'Empty id' },
        { type: 'quiz', concept_id: 'scram' },
        { type: 'lesson', concept_id: 'scram', concept_name: 'Scram' },
      ])
    );
    expect(result.kind === 'answer' && result.actions).toEqual([
      { type: 'lesson', conceptId: 'scram', conceptName: 'Scram' },
    ]);
  });

  it('defaults to no actions when the field is missing or not a list', () => {
    expect(parseChatResponse(success('ok', ['A.pdf'], 1))).toMatchObject({ kind: 'answer', actions: [] });
    expect(parseChatResponse(withActions({ type: 'quiz' }))).toMatchObject({ kind: 'answer', actions: [] });
  });

  it('keeps actions on a "not in the material" reply too', () => {
    const body = withActions([{ type: 'quiz', concept_id: 'scram', concept_name: 'Scram' }], ['RTM.pdf']);
    (body.data.info as Record<string, unknown>).grounded = false;
    expect(parseChatResponse(body)).toEqual({
      kind: 'notInMaterial',
      text: 'A scram is a rapid shutdown.',
      actions: [{ type: 'quiz', conceptId: 'scram', conceptName: 'Scram' }],
    });
  });

  it('treats an action-only reply ("quiz me on scrams") as an answer, not "not in the material"', () => {
    // Live /learning/agent shape: no sources, grounded false, one action.
    const body = withActions([{ type: 'quiz', concept_id: 'Scram', concept_name: 'Scram' }], []);
    (body.data.info as Record<string, unknown>).grounded = false;
    expect(parseChatResponse(body)).toEqual({
      kind: 'answer',
      text: 'A scram is a rapid shutdown.',
      sources: [],
      passageCount: 0,
      actions: [{ type: 'quiz', conceptId: 'Scram', conceptName: 'Scram' }],
    });
  });
});

describe('classifyChatError', () => {
  it('spots the hourly limit and keeps the server’s wording', () => {
    const error = { response: { status: 429, data: { detail: 'Guest Chat is limited to 10 questions per hour.' } } };
    expect(classifyChatError(error)).toEqual({
      reason: 'rateLimited',
      message: 'Guest Chat is limited to 10 questions per hour.',
    });
  });

  it('spots guest AI being switched off', () => {
    const error = { response: { status: 503, data: { message: 'Guest AI features are not available right now.' } } };
    expect(classifyChatError(error)).toEqual({
      reason: 'guestUnavailable',
      message: 'Guest AI features are not available right now.',
    });
  });

  it('calls anything else a plain error', () => {
    expect(classifyChatError(new Error('Network Error')).reason).toBe('error');
  });
});

describe('matchConcept', () => {
  const concepts = [
    { id: 'period', name: 'Reactor period' },
    { id: 'reactor', name: 'Reactor' },
    { id: 'xe', name: 'Xenon-135' },
  ];

  it('finds the longest concept name mentioned, ignoring case', () => {
    expect(matchConcept('Why is the REACTOR PERIOD negative?', concepts)?.id).toBe('period');
    expect(matchConcept('what does a reactor do', concepts)?.id).toBe('reactor');
    expect(matchConcept('xenon-135 after a trip', concepts)?.id).toBe('xe');
  });

  it('matches whole words only', () => {
    expect(matchConcept('reactors in general', concepts)).toBeUndefined();
  });

  it('returns nothing when no concept is named', () => {
    expect(matchConcept('hello', concepts)).toBeUndefined();
  });
});

describe('titleFrom', () => {
  it('uses the question, trimmed to a sidebar-friendly length', () => {
    expect(titleFrom('  Why does decay heat matter?  ')).toBe('Why does decay heat matter?');
    expect(titleFrom('a'.repeat(80))).toHaveLength(60);
  });
});

describe('agentHistory', () => {
  const user = (id: string, text: string): AskTurn => ({ id, role: 'user', text });
  const cora = (id: string, reply: Extract<AskTurn, { role: 'cora' }>['reply']): AskTurn => ({
    id,
    role: 'cora',
    question: 'q',
    reply,
  });

  it('keeps the text of questions and finished answers, skipping pending and failed replies', () => {
    const turns: AskTurn[] = [
      user('u1', 'What is decay heat?'),
      cora('c1', { kind: 'answer', text: 'Heat after shutdown.', sources: ['A.pdf'], passageCount: 1 }),
      user('u2', 'And xenon?'),
      cora('c2', { kind: 'failed', reason: 'error', message: 'nope' }),
      user('u3', 'Weather?'),
      cora('c3', { kind: 'notInMaterial', text: 'Not covered.' }),
      user('u4', 'Still waiting'),
      cora('c4', { kind: 'pending' }),
    ];
    expect(agentHistory(turns)).toEqual([
      { role: 'user', text: 'What is decay heat?' },
      { role: 'cora', text: 'Heat after shutdown.' },
      { role: 'user', text: 'And xenon?' },
      { role: 'user', text: 'Weather?' },
      { role: 'cora', text: 'Not covered.' },
      { role: 'user', text: 'Still waiting' },
    ]);
  });

  it('sends at most the last 8 turns', () => {
    const turns = Array.from({ length: 12 }, (_, index) => user(`u${index}`, `q${index}`));
    const history = agentHistory(turns);
    expect(history).toHaveLength(8);
    expect(history[0].text).toBe('q4');
    expect(history[7].text).toBe('q11');
  });

  it('is empty for a new session', () => {
    expect(agentHistory(undefined)).toEqual([]);
  });
});
