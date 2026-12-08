import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { addFile, getFile } from '@/db/filesRepo';
import { migrate } from '@/db/migrate';
import { readFileText } from '@/services/files';

import { NovaDocs } from '../modules/nova-docs';
import { openTestDatabase } from './sqlite';

// Reading scans: a PDF with no text layer, or a photo, goes to the phone's
// OCR. The fake module stands in for PdfBox and ML Kit.

jest.mock('../modules/nova-docs', () => ({
  NovaDocs: { extractText: jest.fn(), recognizeText: jest.fn() },
}));
const docs = NovaDocs as unknown as {
  extractText: jest.Mock<(uri: string, kind: string) => Promise<{ text: string; pages: number | null; error: string | null }>>;
  recognizeText?: jest.Mock<(uri: string, kind: string) => Promise<{ text: string; pages: number | null; error: string | null }>>;
};
const recognize = docs.recognizeText!;

let db: SQLiteDatabase;
const add = (name: string) => addFile(db, { name, uri: `file:///files/${name}` });

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  docs.extractText.mockReset();
  recognize.mockReset();
  docs.recognizeText = recognize;
});

describe('reading text from scans', () => {
  test('a PDF with text is read as before, without OCR', async () => {
    docs.extractText.mockResolvedValue({ text: 'Offer letter', pages: 1, error: null });
    const file = await add('offer.pdf');
    await readFileText(db, file);
    expect(recognize).not.toHaveBeenCalled();
    expect((await getFile(db, file.id))?.text).toBe('Offer letter');
  });

  test('a scanned PDF is read from its page images', async () => {
    docs.extractText.mockResolvedValue({ text: '  \n', pages: 3, error: null });
    recognize.mockResolvedValue({ text: 'आधार कार्ड', pages: 3, error: null });
    const file = await add('aadhaar.pdf');
    await readFileText(db, file);
    expect(recognize).toHaveBeenCalledWith(file.uri, 'pdf');
    expect(await getFile(db, file.id)).toMatchObject({ status: 'done', text: 'आधार कार्ड', pages: 3 });
  });

  test('a scan with nothing readable, or a password-protected PDF, says why', async () => {
    docs.extractText.mockResolvedValue({ text: '', pages: 1, error: null });
    recognize.mockResolvedValue({ text: '', pages: 1, error: null });
    const blurry = await add('blurry.pdf');
    await readFileText(db, blurry);
    expect((await getFile(db, blurry.id))?.error).toMatch(/even reading the page images/);

    docs.extractText.mockResolvedValue({ text: '', pages: null, error: 'This PDF is password-protected.' });
    const locked = await add('locked.pdf');
    await readFileText(db, locked);
    expect(recognize).toHaveBeenCalledTimes(1);
    expect((await getFile(db, locked.id))?.error).toBe('This PDF is password-protected.');
  });

  test('a photo of a document is read with OCR', async () => {
    recognize.mockResolvedValue({ text: 'Electricity bill ₹1,240', pages: null, error: null });
    const file = await add('bill.jpg');
    await readFileText(db, file);
    expect(recognize).toHaveBeenCalledWith(file.uri, 'image');
    expect(await getFile(db, file.id)).toMatchObject({ kind: 'image', status: 'done', text: 'Electricity bill ₹1,240' });
  });

  test('on a build without OCR, scans and photos say a newer Nova is needed', async () => {
    delete docs.recognizeText;
    docs.extractText.mockResolvedValue({ text: '', pages: 2, error: null });
    const scan = await add('scan.pdf');
    await readFileText(db, scan);
    expect((await getFile(db, scan.id))?.error).toMatch(/needs Nova 0\.6\.0/);
    const photo = await add('photo.png');
    await readFileText(db, photo);
    expect((await getFile(db, photo.id))?.error).toMatch(/needs Nova 0\.6\.0/);
  });
});
