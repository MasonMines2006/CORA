import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApiError } from '../../API/authApi';
import TutorSettingsAdmin from './TutorSettingsAdmin';

// vi.mock is hoisted, so the fakes must be created with vi.hoisted.
const api = vi.hoisted(() => ({
  listTutorSettings: vi.fn(),
  saveTutorSetting: vi.fn(),
  resetTutorSetting: vi.fn(),
}));
vi.mock('../../API/adminTeachingApi', () => api);
vi.mock('../../context/session', () => ({
  useSession: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: 1, email: 'me@school.edu', role: 'admin' },
  }),
}));

const TOOLS = {
  search_course_material: { enabled: true, description: 'Search.' },
  start_quiz: { enabled: true, description: 'Quiz.' },
  start_lesson: { enabled: true, description: 'Lesson.' },
};
const setting = (key: string, value: unknown, isCustom = false) => ({
  key,
  default: value,
  value,
  is_custom: isCustom,
  updated_by: isCustom ? 'me@school.edu' : null,
  updated_at: null,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <TutorSettingsAdmin />
    </MemoryRouter>
  );

const card = (title: string) => screen.getByRole('region', { name: title });

describe('TutorSettingsAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listTutorSettings.mockResolvedValue([
      setting('agent.system_prompt', 'Be a tutor.'),
      setting('agent.tools', TOOLS),
      setting('quiz.easy', 'Easy things.', true),
    ]);
  });

  it('shows each setting with whether it is edited', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Ask tutor instructions' })).toBeInTheDocument();
    expect(within(card('Ask tutor instructions')).getByText('Default')).toBeInTheDocument();
    expect(within(card('Easy quiz guidance')).getByText('Edited')).toBeInTheDocument();
  });

  it('saves edited text, and Save is off until something changes', async () => {
    api.saveTutorSetting.mockResolvedValue(setting('agent.system_prompt', 'Be brief.', true));
    renderPage();
    const prompt = await screen.findByRole('textbox', { name: 'Ask tutor instructions' });
    const save = within(card('Ask tutor instructions')).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();

    fireEvent.change(prompt, { target: { value: 'Be brief.' } });
    fireEvent.click(save);

    await waitFor(() => expect(api.saveTutorSetting).toHaveBeenCalledWith('agent.system_prompt', 'Be brief.'));
    expect(await within(card('Ask tutor instructions')).findByText('Edited')).toBeInTheDocument();
  });

  it('switches a tool off and saves the whole tool list', async () => {
    api.saveTutorSetting.mockResolvedValue(setting('agent.tools', TOOLS, true));
    renderPage();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Offer a quiz/ }));
    fireEvent.click(within(card('Ask tutor tools')).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.saveTutorSetting).toHaveBeenCalledWith('agent.tools', {
        ...TOOLS,
        start_quiz: { enabled: false, description: 'Quiz.' },
      })
    );
  });

  it('resets an edited setting to its default', async () => {
    api.resetTutorSetting.mockResolvedValue(setting('quiz.easy', 'Default easy.'));
    renderPage();
    await screen.findByRole('heading', { name: 'Easy quiz guidance' });
    fireEvent.click(within(card('Easy quiz guidance')).getByRole('button', { name: 'Reset to default' }));

    await waitFor(() => expect(api.resetTutorSetting).toHaveBeenCalledWith('quiz.easy'));
    expect(await screen.findByRole('textbox', { name: 'Easy quiz guidance' })).toHaveValue('Default easy.');
  });

  it("shows the server's message when a save is refused", async () => {
    api.saveTutorSetting.mockRejectedValue(new AuthApiError(422, 'The instructions cannot be empty'));
    renderPage();
    fireEvent.change(await screen.findByRole('textbox', { name: 'Ask tutor instructions' }), {
      target: { value: ' ' },
    });
    fireEvent.click(within(card('Ask tutor instructions')).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The instructions cannot be empty');
  });
});
