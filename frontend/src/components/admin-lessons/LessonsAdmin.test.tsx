import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LessonsAdmin from './LessonsAdmin';

// vi.mock is hoisted, so the fakes must be created with vi.hoisted.
const api = vi.hoisted(() => ({
  listEditableLessons: vi.fn(),
  getEditorLesson: vi.fn(),
  saveEditorLesson: vi.fn(),
  revertEditorLesson: vi.fn(),
}));
vi.mock('../../API/adminTeachingApi', () => api);
vi.mock('../../context/session', () => ({
  useSession: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: 1, email: 'me@school.edu', role: 'admin' },
  }),
}));

const CONCEPT = { id: 'decay-heat', name: 'Decay heat' };
const LESSON = {
  core_idea: 'Generated core idea.',
  how_it_works: '- Decay',
  application: 'Shutdown.',
  quick_check: {
    question: 'What keeps making heat?',
    options: ['Fission products', 'Rods', 'Pumps', 'Moderator'],
    answer_index: 0,
    explanation: 'They decay.',
  },
  titles: { core_idea: 'Core idea', how_it_works: 'How it works', application: 'In the material' },
};
const editorLesson = (isEdited: boolean, lesson = LESSON) => ({
  concept: CONCEPT,
  lesson,
  is_edited: isEdited,
  updated_by: isEdited ? 'me@school.edu' : null,
  updated_at: null,
  sources: ['a.pdf'],
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <LessonsAdmin />
    </MemoryRouter>
  );

const openDecayHeat = async () => {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /Decay heat/ }));
  return screen.findByRole('textbox', { name: 'Step 1 text' });
};

describe('LessonsAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listEditableLessons.mockResolvedValue([
      { concept: CONCEPT, is_edited: false, updated_by: null, updated_at: null },
      { concept: { id: 'reactivity', name: 'Reactivity' }, is_edited: true, updated_by: 'x', updated_at: null },
    ]);
    api.getEditorLesson.mockResolvedValue(editorLesson(false));
  });

  it('lists concepts and marks the edited ones', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: /Reactivity\s*Edited/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decay heat' })).toBeInTheDocument();
  });

  it('opens the lesson students currently get', async () => {
    const step1 = await openDecayHeat();
    expect(api.getEditorLesson).toHaveBeenCalledWith('decay-heat');
    expect(step1).toHaveValue('Generated core idea.');
    expect(screen.getByText('AI generated')).toBeInTheDocument();
  });

  it('saves an edit, including a new correct answer', async () => {
    api.saveEditorLesson.mockImplementation(async (_id, edit) => editorLesson(true, edit));
    const step1 = await openDecayHeat();

    fireEvent.change(step1, { target: { value: 'Admin wrote this.' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Option 3 is correct' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save lesson' }));

    await waitFor(() => expect(api.saveEditorLesson).toHaveBeenCalled());
    const [conceptId, edit] = api.saveEditorLesson.mock.calls[0];
    expect(conceptId).toBe('decay-heat');
    expect(edit.core_idea).toBe('Admin wrote this.');
    expect(edit.quick_check.answer_index).toBe(2);
    expect(await screen.findByText(/Students now get this version/)).toBeInTheDocument();
  });

  it('reverts an edited lesson to the generated one', async () => {
    api.getEditorLesson.mockResolvedValue(editorLesson(true, { ...LESSON, core_idea: 'Admin wrote this.' }));
    api.revertEditorLesson.mockResolvedValue(editorLesson(false));
    await openDecayHeat();

    fireEvent.click(screen.getByRole('button', { name: 'Revert to generated' }));

    await waitFor(() => expect(api.revertEditorLesson).toHaveBeenCalledWith('decay-heat'));
    expect(await screen.findByRole('textbox', { name: 'Step 1 text' })).toHaveValue('Generated core idea.');
  });
});
