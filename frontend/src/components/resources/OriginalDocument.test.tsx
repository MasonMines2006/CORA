import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResourceFile } from '../../API/Index';
import OriginalDocument from './OriginalDocument';

vi.mock('../../API/Index', () => ({
  getResourceFile: vi.fn(),
}));

const FILE_NAME = 'Lab#5 - Control Rod Calibration.pdf';
const OBJECT_URL = 'blob:http://localhost/lab5';

describe('OriginalDocument', () => {
  // jsdom has no object URLs at all, so give it stand-ins for the two we use.
  const createObjectURL = vi.fn(() => OBJECT_URL);
  const revokeObjectURL = vi.fn();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;

  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    vi.mocked(getResourceFile).mockReset();
  });

  it('shows the fetched PDF in a frame, with an Open in new tab link', async () => {
    const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    vi.mocked(getResourceFile).mockResolvedValue(pdf);
    render(<OriginalDocument fileName={FILE_NAME} title='Lab#5 - Control Rod Calibration' />);

    expect(screen.getByLabelText('Loading the original document')).toBeInTheDocument();
    const frame = await screen.findByTitle('Lab#5 - Control Rod Calibration (original PDF)');
    expect(frame).toHaveAttribute('src', OBJECT_URL);
    expect(getResourceFile).toHaveBeenCalledWith(FILE_NAME, expect.anything());
    expect(createObjectURL).toHaveBeenCalledWith(pdf);

    const link = screen.getByRole('link', { name: /open in new tab/i });
    expect(link).toHaveAttribute('href', OBJECT_URL);
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('frees the object URL when it goes away', async () => {
    vi.mocked(getResourceFile).mockResolvedValue(new Blob(['%PDF']));
    const { unmount } = render(<OriginalDocument fileName={FILE_NAME} title='Lab' />);
    await screen.findByTitle('Lab (original PDF)');
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL);
  });

  it('says so when the document is no longer published', async () => {
    vi.mocked(getResourceFile).mockRejectedValue({ response: { status: 404 } });
    render(<OriginalDocument fileName={FILE_NAME} title='Lab' />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/original file isn't available/i);
  });

  it('offers Try again after a network failure', async () => {
    vi.mocked(getResourceFile)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Blob(['%PDF']));
    render(<OriginalDocument fileName={FILE_NAME} title='Lab' />);

    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    expect(await screen.findByTitle('Lab (original PDF)')).toBeInTheDocument();
    expect(getResourceFile).toHaveBeenCalledTimes(2);
  });
});
