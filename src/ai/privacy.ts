import type { SQLiteDatabase } from 'expo-sqlite';

import { getSetting, setSetting } from '@/db/settingsRepo';

import type { ChatMessage, ChatRequest } from './types';

/** Parts of Nova, and web search, that the user can keep away from the AI. */
export const AREAS = {
  notes: 'Notes',
  files: 'Files',
  chats: 'Past chats',
  memories: 'Memories',
  reminders: 'Reminders',
  music: 'Music',
  web: 'Web search',
} as const;
export type Area = keyof typeof AREAS;

export interface AiPrivacy {
  /** Areas the AI can't see or change. */
  off: Area[];
  /** Long numbers (accounts, cards, Aadhaar) and PAN are masked before anything is sent. */
  hideNumbers: boolean;
  /** Ask before a tool sends the user's notes, files, chats or reminders to the AI. */
  askBeforeSending: boolean;
  /** Nothing personal is sent: no memories, instructions or tools that read the user's things. */
  privateMode: boolean;
}

export const DEFAULT_PRIVACY: AiPrivacy = { off: [], hideNumbers: true, askBeforeSending: false, privateMode: false };

export async function loadAiPrivacy(db: SQLiteDatabase): Promise<AiPrivacy> {
  try {
    const saved = JSON.parse((await getSetting(db, 'ai_privacy')) ?? '{}') as Partial<AiPrivacy>;
    return { ...DEFAULT_PRIVACY, ...saved, off: (saved.off ?? []).filter((a) => a in AREAS) };
  } catch {
    return DEFAULT_PRIVACY;
  }
}

export async function saveAiPrivacy(db: SQLiteDatabase, privacy: AiPrivacy) {
  await setSetting(db, 'ai_privacy', JSON.stringify(privacy));
}

// 9+ digits, allowing spaces or dashes between groups (cards, Aadhaar, bank accounts); dates, times and amounts are shorter.
const LONG_NUMBER = /\b\d(?:[ -]?\d){8,}\b/g;
const PAN = /\b[A-Z]{5}\d{4}[A-Z]\b/g;

/** Masks long numbers to their last 4 digits and PANs entirely, so the AI can still tell them apart. */
export function hideNumbers(text: string) {
  return text
    .replace(LONG_NUMBER, (n) => `••••${n.replace(/\D/g, '').slice(-4)}`)
    .replace(PAN, '[PAN hidden]');
}

function maskMessage(message: ChatMessage, keepUserText: boolean): ChatMessage {
  if (message.role === 'user' && keepUserText) return message;
  return { ...message, content: hideNumbers(message.content) } as ChatMessage;
}

/** Where the request goes, for the log: the provider's host. */
const hostOf = (baseUrl: string) => baseUrl.match(/^[a-z]+:\/\/(?:[^@/]*@)?([^/:?#]+)/i)?.[1] ?? baseUrl;

/** One line describing what a request carried. */
export function describeRequest(request: ChatRequest) {
  const photos = request.messages.reduce((n, m) => n + (m.role === 'user' ? (m.images?.length ?? 0) : 0), 0);
  const tools = [...new Set(request.messages.flatMap((m) => (m.role === 'tool' ? [m.name] : [])))];
  return [
    `${request.messages.length} message${request.messages.length === 1 ? '' : 's'}`,
    ...(photos ? [`${photos} photo${photos === 1 ? '' : 's'}`] : []),
    ...(tools.length ? [`results of ${tools.join(', ')}`] : []),
  ].join(' · ');
}

const MAX_LOG = 500;

/** Adds a request to the "Sent to AI" log. */
export async function logRequest(db: SQLiteDatabase, { host, model, chars, detail }: Omit<AiLogEntry, 'id' | 'sentAt'>) {
  await db.runAsync('INSERT INTO ai_log (sent_at, host, model, chars, detail) VALUES (?, ?, ?, ?, ?)', Date.now(), host, model, chars, detail);
  await db.runAsync('DELETE FROM ai_log WHERE id <= (SELECT MAX(id) FROM ai_log) - ?', MAX_LOG);
}

/**
 * Runs on every request before it leaves the phone (see setRequestGuard in
 * llm.ts): masks numbers if the user wants that, and logs what was sent.
 */
export function requestGuard(db: SQLiteDatabase) {
  return async (request: ChatRequest): Promise<ChatRequest> => {
    const privacy = await loadAiPrivacy(db);
    const sent = privacy.hideNumbers
      ? {
          ...request,
          system: hideNumbers(request.system),
          messages: request.messages.map((m) => maskMessage(m, !!request.keepUserText)),
        }
      : request;
    const chars = sent.system.length + sent.messages.reduce((n, m) => n + m.content.length, 0);
    await logRequest(db, { host: hostOf(request.provider.baseUrl), model: request.provider.model, chars, detail: describeRequest(sent) });
    return sent;
  };
}

export interface AiLogEntry {
  id: number;
  sentAt: number;
  host: string;
  model: string;
  chars: number;
  detail: string;
}

export async function listAiLog(db: SQLiteDatabase): Promise<AiLogEntry[]> {
  return db.getAllAsync<AiLogEntry>('SELECT id, sent_at AS sentAt, host, model, chars, detail FROM ai_log ORDER BY id DESC LIMIT 200');
}

export async function clearAiLog(db: SQLiteDatabase) {
  await db.runAsync('DELETE FROM ai_log');
}
