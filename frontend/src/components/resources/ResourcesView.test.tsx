import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourcePassages, getResources, ResourceDocument } from '../../API/Index';
import ResourcesView from './ResourcesView';

vi.mock('../../API/Index', () => ({
  getResources: vi.fn(),
  getResourcePassages: vi.fn(),
}));

const DOCUMENTS: ResourceDocument[] = [
  { file_name: 'Lab#5 - Control Rod Calibration.pdf', passage_count: 3, concept_count: 34 },
  { file_name: 'Reactor Kinetics Notes.pdf', passage_count: 1, concept_count: 1 },
];

/** Stands in for StudentApp, which keeps the open document in the URL. */
const Harness = ({ initialDoc }: { initialDoc?: string }) => {
  const [doc, setDoc] = useState<string | undefined>(initialDoc);
  return <ResourcesView selectedDoc={doc} onSelectDoc={setDoc} />;
};

const documentList = () => within(screen.getByRole('list', { name: 'Documents' }));

describe('ResourcesView', () => {
  beforeEach(() => {
    vi.mocked(getResources).mockReset().mockResolvedValue(DOCUMENTS);
    vi.mocked(getResourcePassages).mockReset();
  });

  it('lists every published document with its counts, without the .pdf', async () => {
    render(<Harness />);
    expect(screen.getByRole('heading', { name: 'Everything published for this course' })).toBeInTheDocument();
    const lab = await screen.findByRole('button', { name: /lab#5 - control rod calibration/i });
    expect(lab).toHaveTextContent('3 passages · 34 concepts');
    expect(lab).not.toHaveTextContent('.pdf');
    expect(screen.getByRole('button', { name: /reactor kinetics notes/i })).toHaveTextContent('1 passage · 1 concept');
  });

  it('filters documents by name as you type', async () => {
    render(<Harness />);
    await screen.findByRole('button', { name: /lab#5/i });
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'KINETICS' } });
    expect(documentList().getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /reactor kinetics notes/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'thermal' } });
    expect(screen.getByText(/no documents match/i)).toBeInTheDocument();
  });

  it('says so when nothing has been published', async () => {
    vi.mocked(getResources).mockResolvedValue([]);
    render(<Harness />);
    expect(await screen.findByRole('heading', { name: 'Nothing has been published yet' })).toBeInTheDocument();
  });

  it('shows an error with Try again, which loads the list again', async () => {
    vi.mocked(getResources).mockRejectedValueOnce(new Error('offline'));
    render(<Harness />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the course resources");
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: /lab#5/i })).toBeInTheDocument();
    expect(getResources).toHaveBeenCalledTimes(2);
  });

  it('opens a document and shows its passages in order', async () => {
    vi.mocked(getResourcePassages).mockResolvedValue({
      file_name: DOCUMENTS[0].file_name,
      total: 2,
      passages: [
        { index: 0, text: 'First passage.\n  Indented line.' },
        { index: 1, text: 'Second passage.' },
      ],
    });
    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: /lab#5/i }));

    expect(await screen.findByText('Second passage.')).toBeInTheDocument();
    expect(getResourcePassages).toHaveBeenCalledWith(DOCUMENTS[0].file_name, 0, 20, expect.anything());
    expect(screen.getByRole('heading', { name: 'Lab#5 - Control Rod Calibration', level: 2 })).toBeInTheDocument();
    const passages = screen.getAllByRole('article');
    expect(passages[0]).toHaveTextContent('Passage 1');
    expect(passages[1]).toHaveTextContent('Second passage.');
    // No more to load: every passage is on screen.
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('loads more passages while there are more to read', async () => {
    vi.mocked(getResourcePassages)
      .mockResolvedValueOnce({
        file_name: DOCUMENTS[0].file_name,
        total: 3,
        passages: [
          { index: 0, text: 'One.' },
          { index: 1, text: 'Two.' },
        ],
      })
      .mockResolvedValueOnce({ file_name: DOCUMENTS[0].file_name, total: 3, passages: [{ index: 2, text: 'Three.' }] });
    render(<Harness initialDoc={DOCUMENTS[0].file_name} />);

    fireEvent.click(await screen.findByRole('button', { name: /load more/i }));
    expect(await screen.findByText('Three.')).toBeInTheDocument();
    expect(getResourcePassages).toHaveBeenLastCalledWith(DOCUMENTS[0].file_name, 2, 20);
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('goes back to the list from the reader', async () => {
    vi.mocked(getResourcePassages).mockResolvedValue({ file_name: 'x', total: 0, passages: [] });
    render(<Harness initialDoc={DOCUMENTS[1].file_name} />);
    fireEvent.click(await screen.findByRole('button', { name: /all resources/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /all resources/i })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /pick a document/i })).toBeInTheDocument();
  });

  it('explains when an opened document is no longer published', async () => {
    vi.mocked(getResourcePassages).mockRejectedValue({ response: { status: 404 } });
    render(<Harness initialDoc='Withdrawn.pdf' />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This document is no longer published');
  });
});
