import type { SQLiteDatabase } from 'expo-sqlite';

export type FileKind = 'pdf' | 'docx' | 'txt' | 'image' | 'other';
export type ExtractionStatus = 'pending' | 'done' | 'failed';
export type FileAuthor = 'user' | 'ai';

/** A file in the list, without its text. */
export interface FileSummary {
  id: number;
  name: string;
  /** file:// path inside Nova's documents folder (or a data URI in the web preview). */
  uri: string;
  mimeType: string | null;
  size: number | null;
  kind: FileKind;
  status: ExtractionStatus;
  /** Why no text could be read, when status is 'failed'. */
  error: string | null;
  pages: number | null;
  /** Length of the text Nova read from it. */
  textLength: number;
  createdBy: FileAuthor;
  createdAt: number;
  /** Kept away from Nova's AI: its tools act as if the file isn't there. */
  hiddenFromAi: boolean;
}

export interface FileRecord extends FileSummary {
  text: string | null;
}

export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
} as const;

/** What kind of file this is, from its type or else its name. */
export function fileKind(name: string, mimeType: string | null | undefined): FileKind {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (mimeType === MIME.pdf || ext === 'pdf') return 'pdf';
  if (mimeType === MIME.docx || ext === 'docx') return 'docx';
  if (mimeType?.startsWith('text/') || ext === 'txt' || ext === 'md') return 'txt';
  if (mimeType?.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp'].includes(ext ?? '')) return 'image';
  return 'other';
}

interface FileRow {
  id: number;
  name: string;
  uri: string;
  mime_type: string | null;
  size: number | null;
  extraction_status: ExtractionStatus;
  extraction_error: string | null;
  page_count: number | null;
  text_length: number | null;
  created_by: FileAuthor;
  created_at: number;
  hidden_from_ai: number;
  extracted_text?: string | null;
}

function toSummary(row: FileRow): FileSummary {
  return {
    id: row.id,
    name: row.name,
    uri: row.uri,
    mimeType: row.mime_type,
    size: row.size,
    kind: fileKind(row.name, row.mime_type),
    status: row.extraction_status,
    error: row.extraction_error,
    pages: row.page_count,
    textLength: row.text_length ?? 0,
    createdBy: row.created_by,
    createdAt: row.created_at,
    hiddenFromAi: !!row.hidden_from_ai,
  };
}

const SUMMARY_COLUMNS =
  'id, name, uri, mime_type, size, extraction_status, extraction_error, page_count, LENGTH(extracted_text) AS text_length, created_by, created_at, hidden_from_ai';

/** Escapes LIKE wildcards so a search for "100%" means the text "100%". */
const likeWord = (word: string) => `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export interface FileFilter {
  /** Words that must all appear in the file's name or its text. */
  query?: string;
  /** Match the name only, not the text inside. */
  nameOnly?: boolean;
  createdBy?: FileAuthor;
  /** For the AI: leave out files hidden from it. */
  forAi?: boolean;
  limit?: number;
}

/** Files, newest first. With a query, files whose name matches come before ones that match only inside. */
export async function listFiles(db: SQLiteDatabase, { query, nameOnly, createdBy, forAi, limit = 500 }: FileFilter = {}) {
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  const words = (query ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
  for (const word of words) {
    conditions.push(nameOnly ? "name LIKE ? ESCAPE '\\'" : "(name LIKE ? ESCAPE '\\' OR IFNULL(extracted_text, '') LIKE ? ESCAPE '\\')");
    params.push(likeWord(word));
    if (!nameOnly) params.push(likeWord(word));
  }
  if (createdBy) {
    conditions.push('created_by = ?');
    params.push(createdBy);
  }
  if (forAi) conditions.push('hidden_from_ai = 0');
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const nameFirst = words.length
    ? `(${words.map(() => "name LIKE ? ESCAPE '\\'").join(' AND ')}) DESC, `
    : '';
  const rows = await db.getAllAsync<FileRow>(
    `SELECT ${SUMMARY_COLUMNS} FROM files ${where} ORDER BY ${nameFirst}created_at DESC, id DESC LIMIT ?`,
    ...params,
    ...words.map(likeWord),
    limit
  );
  return rows.map(toSummary);
}

/** How many files there are, whoever added them. */
export async function countFiles(db: SQLiteDatabase) {
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM files'))?.n ?? 0;
}

export async function getFile(db: SQLiteDatabase, id: number, { forAi = false } = {}): Promise<FileRecord | null> {
  const row = await db.getFirstAsync<FileRow>(
    `SELECT ${SUMMARY_COLUMNS}, extracted_text FROM files WHERE id = ?${forAi ? ' AND hidden_from_ai = 0' : ''}`,
    id
  );
  return row ? { ...toSummary(row), text: row.extracted_text ?? null } : null;
}

export interface NewFile {
  name: string;
  uri: string;
  mimeType?: string | null;
  size?: number | null;
  createdBy?: FileAuthor;
  /** Text already known, such as a file the AI wrote; it's then ready straight away. */
  text?: string;
}

export async function addFile(db: SQLiteDatabase, file: NewFile): Promise<FileSummary> {
  const ready = file.text !== undefined;
  const result = await db.runAsync(
    'INSERT INTO files (name, uri, mime_type, size, extracted_text, extraction_status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    file.name,
    file.uri,
    file.mimeType ?? null,
    file.size ?? null,
    file.text ?? null,
    ready ? 'done' : 'pending',
    file.createdBy ?? 'user',
    Date.now()
  );
  const saved = await getFile(db, result.lastInsertRowId);
  if (!saved) throw new Error('The file could not be saved.');
  const { text: _text, ...summary } = saved;
  return summary;
}

/** Records the result of reading a file's text. */
export async function setExtraction(
  db: SQLiteDatabase,
  id: number,
  result: { status: 'done' | 'failed'; text?: string | null; error?: string | null; pages?: number | null }
) {
  await db.runAsync(
    'UPDATE files SET extraction_status = ?, extracted_text = ?, extraction_error = ?, page_count = ? WHERE id = ?',
    result.status,
    result.text ?? null,
    result.error ?? null,
    result.pages ?? null,
    id
  );
}

/** Files whose text hasn't been read yet, such as ones imported just before Nova was closed. */
export async function listPendingFiles(db: SQLiteDatabase) {
  const rows = await db.getAllAsync<FileRow>(`SELECT ${SUMMARY_COLUMNS} FROM files WHERE extraction_status = 'pending' ORDER BY id`);
  return rows.map(toSummary);
}

export async function setFileHiddenFromAi(db: SQLiteDatabase, id: number, hidden: boolean) {
  await db.runAsync('UPDATE files SET hidden_from_ai = ? WHERE id = ?', hidden ? 1 : 0, id);
}

export async function renameFile(db: SQLiteDatabase, id: number, name: string) {
  await db.runAsync('UPDATE files SET name = ? WHERE id = ?', name, id);
}

export async function deleteFileRow(db: SQLiteDatabase, id: number) {
  await db.runAsync('DELETE FROM files WHERE id = ?', id);
}
