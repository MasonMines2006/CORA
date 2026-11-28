import { ResourceDocument } from '../../API/Index';

/** How many passages the reader asks for at a time. */
export const PASSAGE_PAGE_SIZE = 20;

/** "Lab#5 - Control Rod Calibration.pdf" reads better without the extension. */
export const displayName = (fileName: string): string => fileName.replace(/\.pdf$/i, '');

/** Case-insensitive match on the file name; an empty search matches everything. */
export const filterDocuments = (documents: ResourceDocument[], query: string): ResourceDocument[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return documents;
  }
  return documents.filter((document) => document.file_name.toLowerCase().includes(needle));
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** "12 passages · 34 concepts", or "1 passage · 1 concept". */
export const countsLabel = (document: ResourceDocument): string =>
  `${plural(document.passage_count, 'passage')} · ${plural(document.concept_count, 'concept')}`;

export const passageCountLabel = (count: number): string => plural(count, 'passage');
