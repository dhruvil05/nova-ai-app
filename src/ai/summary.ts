import type { SQLiteDatabase } from 'expo-sqlite';

import { getConversationSummary, listMessages, setConversationSummary } from '@/db/conversationsRepo';

import { chat, type ProviderConfig } from './llm';
import { historyStart } from './prompt';

/** Summarise once this many messages have dropped out of the context, not on every reply. */
export const SUMMARY_BATCH = 4;
const SUMMARY_TOKENS = 400;
/** Each message is cut to this for the summary request. */
const MAX_MESSAGE_CHARS = 800;

const SUMMARY_PROMPT = [
  'You keep a running summary of a conversation between a user and Nova, their assistant.',
  'Update the summary with the new messages. Keep facts, names, numbers, decisions and open questions that later replies may need; drop small talk.',
  'Write at most 120 words of plain text, in the language of the conversation. Reply with the summary only.',
].join('\n');

/** Chats being summarised right now, so two quick replies don't summarise the same messages twice. */
const running = new Set<number>();

/**
 * Folds messages that no longer fit in the context into the chat's running
 * summary (spec §8.5). Does nothing until SUMMARY_BATCH new messages have
 * dropped out. Resolves true if the summary changed; a failure keeps the old one.
 */
export async function updateSummary(db: SQLiteDatabase, conversationId: number, provider: ProviderConfig): Promise<boolean> {
  if (running.has(conversationId)) return false;
  running.add(conversationId);
  try {
    const messages = await listMessages(db, conversationId);
    const { summary, summaryUntil } = await getConversationSummary(db, conversationId);
    const dropped = messages
      .slice(0, historyStart(messages))
      .filter((m) => m.id > summaryUntil && m.role !== 'tool' && m.text.trim());
    if (dropped.length < SUMMARY_BATCH) return false;

    const transcript = dropped
      .map((m) => `${m.role === 'user' ? 'User' : 'Nova'}: ${m.text.trim().slice(0, MAX_MESSAGE_CHARS)}`)
      .join('\n\n');
    const { text } = await chat({
      provider,
      system: SUMMARY_PROMPT,
      messages: [{ role: 'user', content: `Summary so far:\n${summary?.trim() || '(none yet)'}\n\nNew messages:\n${transcript}` }],
      maxTokens: SUMMARY_TOKENS,
      onDelta: () => {},
    });
    const next = text.trim();
    if (!next) return false;
    await setConversationSummary(db, conversationId, next, dropped[dropped.length - 1].id);
    return true;
  } catch {
    return false;
  } finally {
    running.delete(conversationId);
  }
}
