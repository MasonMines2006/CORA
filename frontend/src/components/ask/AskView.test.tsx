import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askAgent, resolveConceptText } from '../../API/Index';
import { chatBotAPI } from '../../services/QnaAPI';
import AskView, { AskViewProps } from './AskView';
import { useSessionStore } from './useSessionStore';

// The source panels link to the Resources page, so every render needs a router.
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

vi.mock('../../services/QnaAPI', () => ({ chatBotAPI: vi.fn() }));
vi.mock('../../API/Index', () => ({
  getLearningSources: vi.fn().mockResolvedValue({ concept: {}, passages: [] }),
  resolveConceptText: vi.fn(),
  askAgent: vi.fn(),
}));

const concept = (id: string, name: string) => ({
  id,
  name,
  chunk_count: 4,
  document_count: 1,
  connectivity: 1,
  sources: ['NE235_L07.pdf'],
});
const concepts = [concept('period', 'Reactor period'), concept('decay', 'Decay heat')];

// The real return type is an AxiosResponse; tests only need `data`, hence the cast at the end.
const reply = (message: string, sources: string[], chunks = 2) =>
  ({
    response: {
      data: {
        status: 'Success',
        data: {
          message,
          info: {
            sources,
            nodedetails: { chunkdetails: Array.from({ length: chunks }, () => ({ id: 'c', score: 1 })) },
          },
        },
      },
    },
    timeTaken: 10,
  }) as unknown as Awaited<ReturnType<typeof chatBotAPI>>;

// The agent's reply uses the same envelope as /chat_bot, plus info.actions.
const agentReply = (message: string, sources: string[], actions: object[] = [], grounded = sources.length > 0) =>
  ({
    data: {
      status: 'Success',
      data: { message, info: { sources, grounded, nodedetails: { chunkdetails: [] }, actions } },
    },
  }) as unknown as Awaited<ReturnType<typeof askAgent>>;

const httpError = (status: number, data: object) => Object.assign(new Error('HTTP'), { response: { status, data } });

const Harness = (props: Partial<AskViewProps>) => {
  const store = useSessionStore('test@university.edu');
  const [sessionId, setSessionId] = useState<string>();
  return (
    <AskView
      session={store.sessions.find((session) => session.id === sessionId)}
      concepts={concepts}
      onPromptConsumed={vi.fn()}
      upsert={store.upsert}
      update={store.update}
      onSessionStarted={setSessionId}
      onGuide={vi.fn()}
      onQuiz={vi.fn()}
      onReview={vi.fn()}
      onSignIn={vi.fn()}
      {...props}
    />
  );
};

const askQuestion = (text: string) => {
  fireEvent.change(screen.getByLabelText('Message CORA'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

describe('AskView', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(chatBotAPI).mockReset();
    vi.mocked(resolveConceptText).mockReset();
    // By default the agent endpoint is unreachable, so these tests exercise the classic /chat_bot fallback.
    vi.mocked(askAgent).mockReset().mockRejectedValue(new Error('Network Error'));
  });

  it('starts with questions drawn from published concepts', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Explain Reactor period in plain terms' })).toBeInTheDocument();
  });

  it('answers with its receipts: a grounded badge, source cards and a drawer', async () => {
    vi.mocked(chatBotAPI).mockResolvedValue(
      reply('Decay heat keeps going after a scram.', ['NE235_L11_Decay.pdf', 'RTM.pdf'])
    );
    render(<Harness />);
    askQuestion('Why does decay heat matter?');

    expect(screen.getByText('Why does decay heat matter?', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Why does decay heat matter?' })).toBeInTheDocument();
    expect(await screen.findByText('Grounded in 2 published passages')).toBeInTheDocument();
    expect(chatBotAPI).toHaveBeenCalledWith(
      'Why does decay heat matter?',
      expect.stringMatching(/^s-/),
      '',
      'vector',
      []
    );

    const cards = screen.getByRole('list', { name: 'Sources for this answer' });
    fireEvent.click(within(cards).getByRole('button', { name: /NE235 L11 Decay/ }));
    const drawer = screen.getByRole('complementary', { name: 'NE235 L11 Decay' });
    expect(within(drawer).getByText('NE235_L11_Decay.pdf')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Close sources' })).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('hands off to Quiz me on the concept the question was about', async () => {
    vi.mocked(chatBotAPI).mockResolvedValue(reply('It is set by the delayed neutrons.', ['RTM.pdf']));
    const onQuiz = vi.fn();
    render(<Harness onQuiz={onQuiz} />);
    askQuestion('What sets the reactor period?');
    expect(await screen.findByText('Keep going on')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quiz me on it' }));
    expect(onQuiz).toHaveBeenCalledWith('period');
  });

  it('says plainly when the published material does not cover the question', async () => {
    vi.mocked(chatBotAPI).mockResolvedValue(reply("I couldn't find any relevant documents.", [], 0));
    render(<Harness />);
    askQuestion('What is the Mode 3 shutdown margin?');
    expect(await screen.findByText('No published source')).toBeInTheDocument();
    expect(screen.queryByText(/Grounded in/)).not.toBeInTheDocument();
  });

  it('shows the hourly limit and suggests review cards instead', async () => {
    vi.mocked(chatBotAPI).mockRejectedValue(
      httpError(429, { detail: 'Guest Chat is limited to 10 questions per hour.' })
    );
    const onReview = vi.fn();
    render(<Harness onReview={onReview} />);
    askQuestion('Another question');
    expect(await screen.findByText(/limited to 10 questions per hour/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review cards while you wait' }));
    expect(onReview).toHaveBeenCalled();
  });

  it('offers Sign in when guest AI is switched off', async () => {
    vi.mocked(chatBotAPI).mockRejectedValue(
      httpError(503, { message: 'Guest AI features are not available right now.' })
    );
    const onSignIn = vi.fn();
    render(<Harness onSignIn={onSignIn} />);
    askQuestion('Hello?');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it('keeps the question after a failure and retries it in place', async () => {
    vi.mocked(chatBotAPI)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce(reply('Here it is.', ['RTM.pdf']));
    render(<Harness />);
    askQuestion('Explain prompt criticality');
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Here it is.')).toBeInTheDocument();
    expect(screen.getAllByText('Explain prompt criticality', { selector: 'p' })).toHaveLength(1);
  });

  it('sends Quiz me straight to a concept when the text is just its name, without a search', () => {
    const onQuiz = vi.fn();
    render(<Harness onQuiz={onQuiz} />);

    fireEvent.click(screen.getByRole('button', { name: /quiz/i, pressed: false }));
    askQuestion('Decay heat');
    expect(onQuiz).toHaveBeenCalledWith('decay');
    expect(resolveConceptText).not.toHaveBeenCalled();
    expect(chatBotAPI).not.toHaveBeenCalled();
  });

  it('accepts any question for Guide me by searching the published material', async () => {
    vi.mocked(resolveConceptText).mockResolvedValue([{ id: 'rods', name: 'Control Rods' }]);
    const onGuide = vi.fn();
    render(<Harness onGuide={onGuide} />);

    fireEvent.click(screen.getByRole('button', { name: /guide/i, pressed: false }));
    askQuestion('how do the control rods work?');
    await waitFor(() => expect(onGuide).toHaveBeenCalledWith('rods'));
    expect(resolveConceptText).toHaveBeenCalledWith('how do the control rods work?');
    expect(chatBotAPI).not.toHaveBeenCalled();
  });

  it('searches a full question even when it mentions another concept by name', async () => {
    // "Reactor period" is a concept, but this question is about something else.
    vi.mocked(resolveConceptText).mockResolvedValue([{ id: 'scram', name: 'Scram' }]);
    const onGuide = vi.fn();
    render(<Harness onGuide={onGuide} />);

    fireEvent.click(screen.getByRole('button', { name: /guide/i, pressed: false }));
    askQuestion('what happens to the reactor period during a scram?');
    await waitFor(() => expect(onGuide).toHaveBeenCalledWith('scram'));
  });

  it('says so when the published material has nothing on the question', async () => {
    vi.mocked(resolveConceptText).mockResolvedValue([]);
    const onGuide = vi.fn();
    render(<Harness onGuide={onGuide} />);

    fireEvent.click(screen.getByRole('button', { name: /guide/i, pressed: false }));
    askQuestion('the weather in Raleigh');
    expect(await screen.findByRole('status')).toHaveTextContent('Nothing in the published material');
    expect(onGuide).not.toHaveBeenCalled();
  });

  it('sends a question handed over from another screen exactly once', async () => {
    vi.mocked(chatBotAPI).mockResolvedValue(reply('Answer.', ['RTM.pdf']));
    const onPromptConsumed = vi.fn();
    render(
      <Harness initialPrompt='Explain Decay heat using the course material.' onPromptConsumed={onPromptConsumed} />
    );
    await waitFor(() => expect(chatBotAPI).toHaveBeenCalledTimes(1));
    expect(onPromptConsumed).toHaveBeenCalled();
  });

  describe('with the Ask agent', () => {
    it('does not repeat its offer with the generic "Keep going" box', async () => {
      // The question names "Decay heat", which would normally show "Keep going on Decay heat".
      vi.mocked(askAgent).mockResolvedValue(
        agentReply(
          'Decay heat is heat after shutdown.',
          ['RTM.pdf'],
          [{ type: 'lesson', concept_id: 'decay', concept_name: 'Decay heat' }]
        )
      );
      render(<Harness />);
      askQuestion('Teach me decay heat');

      expect(await screen.findByRole('button', { name: 'Open the Decay heat lesson' })).toBeInTheDocument();
      expect(screen.queryByText('Keep going on')).not.toBeInTheDocument();
    });

    it('answers through the agent and offers its quiz and lesson as next steps', async () => {
      vi.mocked(askAgent).mockResolvedValue(
        agentReply(
          'A scram is a rapid shutdown.',
          ['RTM.pdf'],
          [
            { type: 'quiz', concept_id: 'Scram', concept_name: 'Scram' },
            { type: 'lesson', concept_id: 'decay', concept_name: 'Decay heat' },
          ]
        )
      );
      const onQuiz = vi.fn();
      const onGuide = vi.fn();
      render(<Harness onQuiz={onQuiz} onGuide={onGuide} />);
      askQuestion('What is a scram?');

      fireEvent.click(await screen.findByRole('button', { name: 'Start the Scram quiz' }));
      expect(onQuiz).toHaveBeenCalledWith('Scram');
      fireEvent.click(screen.getByRole('button', { name: 'Open the Decay heat lesson' }));
      expect(onGuide).toHaveBeenCalledWith('decay');
      expect(askAgent).toHaveBeenCalledWith('What is a scram?', []);
      expect(chatBotAPI).not.toHaveBeenCalled();
    });

    it('shows suggested actions on a "not in the material" reply too', async () => {
      vi.mocked(askAgent).mockResolvedValue(
        agentReply(
          "The material doesn't cover that.",
          ['RTM.pdf'],
          [{ type: 'quiz', concept_id: 'scram', concept_name: 'Scram' }],
          false
        )
      );
      render(<Harness />);
      askQuestion('Something odd');
      expect(await screen.findByText('No published source')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Start the Scram quiz' })).toBeInTheDocument();
    });

    it('shows an action-only reply as a plain answer, with no grounding badge or sources', async () => {
      vi.mocked(askAgent).mockResolvedValue(
        agentReply(
          "I've started a quiz on scrams for you.",
          [],
          [{ type: 'quiz', concept_id: 'Scram', concept_name: 'Scram' }],
          false
        )
      );
      render(<Harness />);
      askQuestion('Can you quiz me on scrams?');
      expect(await screen.findByRole('button', { name: 'Start the Scram quiz' })).toBeInTheDocument();
      expect(
        screen.getByText("I've started a quiz on scrams for you.", { selector: '.prose-cora p' })
      ).toBeInTheDocument();
      expect(screen.queryByText(/Grounded in/)).not.toBeInTheDocument();
      expect(screen.queryByText('No published source')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Sources/ })).not.toBeInTheDocument();
    });

    it('sends the earlier turns of the session as history', async () => {
      vi.mocked(askAgent)
        .mockResolvedValueOnce(agentReply('First answer.', ['RTM.pdf']))
        .mockResolvedValueOnce(agentReply('Second answer.', ['RTM.pdf']));
      render(<Harness />);
      askQuestion('First question');
      expect(await screen.findByText('First answer.')).toBeInTheDocument();
      askQuestion('Second question');
      await waitFor(() => expect(askAgent).toHaveBeenCalledTimes(2));
      expect(askAgent).toHaveBeenLastCalledWith('Second question', [
        { role: 'user', text: 'First question' },
        { role: 'cora', text: 'First answer.' },
      ]);
    });

    it('falls back to the classic chat when the agent fails', async () => {
      vi.mocked(askAgent).mockRejectedValue(httpError(500, { detail: 'boom' }));
      vi.mocked(chatBotAPI).mockResolvedValue(reply('Classic answer.', ['RTM.pdf']));
      render(<Harness />);
      askQuestion('Why?');
      expect(await screen.findByText('Classic answer.')).toBeInTheDocument();
      expect(chatBotAPI).toHaveBeenCalledTimes(1);
    });

    it('does not fall back when the agent says the hourly limit is reached', async () => {
      vi.mocked(askAgent).mockRejectedValue(
        httpError(429, { detail: 'Guest Chat is limited to 10 questions per hour.' })
      );
      render(<Harness />);
      askQuestion('One more');
      expect(await screen.findByText(/limited to 10 questions per hour/)).toBeInTheDocument();
      expect(chatBotAPI).not.toHaveBeenCalled();
    });
  });
});
