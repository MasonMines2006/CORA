import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLearningSources } from '../../API/Index';
import PublishedSources from './PublishedSources';

// The source panels link to the Resources page, so every render needs a router.
const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

// The PDF popup's reader loads the file and its passages; these never resolve, so it just shows loading.
vi.mock('../../API/Index', () => ({
  getLearningSources: vi.fn(),
  getResourceFile: vi.fn(() => new Promise(() => {})),
  getResourcePassages: vi.fn(() => new Promise(() => {})),
}));
const data = {
  concept: { id: 'reactor', name: 'Reactor', chunk_count: 2, connectivity: 1, document_count: 2, sources: [] },
  passages: [
    { id: 'a', source: 'A.pdf', text: 'Published A passage' },
    { id: 'b', source: 'B.pdf', text: 'Published B passage' },
  ],
};
const open = (source = 'A.pdf') => fireEvent.click(screen.getByRole('button', { name: `Open source ${source}` }));

describe('PublishedSources', () => {
  beforeEach(() => {
    vi.mocked(getLearningSources).mockReset().mockResolvedValue(data);
  });

  it('loads only when opened, and shows passages from the selected document only', async () => {
    render(<PublishedSources conceptId='reactor' sources={['A.pdf', 'B.pdf']} />);
    expect(getLearningSources).not.toHaveBeenCalled();
    open();
    expect(await screen.findByText('Published A passage')).toBeInTheDocument();
    expect(screen.queryByText('Published B passage')).not.toBeInTheDocument();
    open('B.pdf');
    expect(await screen.findByText('Published B passage')).toBeInTheDocument();
    // The original file opens in a popup over the lesson.
    fireEvent.click(screen.getByRole('button', { name: 'Open the original PDF' }));
    expect(screen.getByRole('dialog', { name: 'Original document: B.pdf' })).toBeInTheDocument();
    expect(screen.queryByText('Published A passage')).not.toBeInTheDocument();
  });

  it('offers retry after failure without leaving the lesson or quiz', async () => {
    vi.mocked(getLearningSources).mockRejectedValueOnce(new Error('offline'));
    render(<PublishedSources conceptId='reactor' sources={['A.pdf']} />);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Published A passage')).toBeInTheDocument();
  });

  it('states when the preview has no passage for that source', async () => {
    render(<PublishedSources conceptId='reactor' sources={['Missing.pdf']} />);
    open('Missing.pdf');
    expect(await screen.findByText('No passage from this document is available in this preview.')).toBeInTheDocument();
  });

  it('aborts a pending request when closed and ignores its late response', async () => {
    let resolve!: (value: typeof data) => void;
    vi.mocked(getLearningSources).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    render(<PublishedSources conceptId='reactor' sources={['A.pdf']} />);
    open();
    const signal = vi.mocked(getLearningSources).mock.calls[0][1];
    fireEvent.click(screen.getByRole('button', { name: 'Close sources' }));
    expect(signal?.aborted).toBe(true);
    resolve(data);
    await waitFor(() => expect(screen.queryByText('Published A passage')).not.toBeInTheDocument());
  });
});
