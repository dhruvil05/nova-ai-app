import { toolResultsAfter, type Message } from '@/db/conversationsRepo';
import { readImageBase64 } from '@/services/attachments';

import type { ChatMessage } from './llm';
import { historyStart } from './prompt';

/** Photos go along with every request, so only the newest few are sent; older ones are mentioned instead. */
export const MAX_SENT_IMAGES = 4;

/** A user message's text and the photos worth sending, read from storage. */
async function userTurn(message: Message, sendable: Set<string>): Promise<ChatMessage> {
  const notes: string[] = [];
  const images = [];
  const skipped = (message.images ?? []).filter((image) => !sendable.has(image.uri)).length;
  if (skipped) notes.push(`(${skipped} earlier ${skipped === 1 ? 'photo' : 'photos'} not shown again)`);
  for (const image of message.images ?? []) {
    if (!sendable.has(image.uri)) continue;
    try {
      images.push({ mimeType: image.mimeType, base64: await readImageBase64(image) });
    } catch {
      notes.push('(a photo could not be read)');
    }
  }
  return { role: 'user', content: [message.text, ...notes].filter(Boolean).join('\n\n'), images: images.length ? images : undefined };
}

/**
 * The recent messages to send, in the provider-neutral format (see
 * historyStart for where they begin), giving every tool call a result,
 * even one that never ran.
 */
export async function toChatHistory(messages: Message[]): Promise<ChatMessage[]> {
  const start = historyStart(messages);
  const sendable = new Set<string>();
  for (let i = messages.length - 1; i >= start && sendable.size < MAX_SENT_IMAGES; i--) {
    for (const image of [...(messages[i].images ?? [])].reverse()) {
      if (sendable.size < MAX_SENT_IMAGES) sendable.add(image.uri);
    }
  }

  const history: ChatMessage[] = [];
  for (let i = start; i < messages.length; i++) {
    const message = messages[i];
    if (message.role === 'user') {
      history.push(await userTurn(message, sendable));
    } else if (message.role === 'assistant') {
      history.push({ role: 'assistant', content: message.text, toolCalls: message.toolCalls });
      const results = toolResultsAfter(messages, i);
      for (const call of message.toolCalls ?? []) {
        const result = results.get(call.id)?.result ?? { error: 'This tool call was stopped before it ran.' };
        history.push({ role: 'tool', toolCallId: call.id, name: call.name, content: JSON.stringify(result) });
      }
    }
  }
  return history;
}
