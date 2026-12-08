import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import { MAX_ROUNDS, runAgent, type AgentStep } from '@/ai/agent';
import { isAbortError, type ProviderConfig } from '@/ai/llm';
import { toChatHistory } from '@/ai/history';
import { systemPrompt } from '@/ai/prompt';
import { updateSummary } from '@/ai/summary';
import { suggestTitle } from '@/ai/title';
import { loadAiPrivacy } from '@/ai/privacy';
import { LOCKED_TOOLS, needsUnlockWhenVoiceTrusted, PRIVATE_TOOLS, TOOLS, withoutAreas } from '@/ai/tools';
import {
  addMessage,
  createConversation,
  deleteMessagesFrom,
  getConversationSummary,
  listMessages,
  renameConversation,
  titleFrom,
  type Message,
  type MessageInput,
} from '@/db/conversationsRepo';
import { listMemories } from '@/db/memoriesRepo';
import { getSetting } from '@/db/settingsRepo';
import { confirm } from '@/lib/confirm';
import type { ImageAttachment } from '@/services/attachments';

import { useLockStore } from './lockStore';
import { activeProviderConfig } from './providerStore';

// Streaming text is flushed to the UI at most this often, so long replies stay smooth.
const FLUSH_MS = 50;

/** The part of a reply that is still streaming in. */
export interface Draft {
  text: string;
  reasoning: string;
}

const EMPTY_DRAFT: Draft = { text: '', reasoning: '' };

interface ChatState {
  conversationId: number | null;
  /**
   * The chat started while the phone was locked. Locked, Nova only talks in
   * this chat, so whoever is holding the phone can't continue the owner's chats.
   */
  restrictedChatId: number | null;
  messages: Message[];
  /** The reply being streamed, or null when nothing is in flight. Empty while tools run. */
  streaming: Draft | null;
  error: string | null;
  open: (db: SQLiteDatabase, conversationId: number | null) => Promise<void>;
  /** Sends a message: text, photos, or both. `voice` asks for a short reply fit to be read aloud. */
  send: (db: SQLiteDatabase, text: string, images?: ImageAttachment[], options?: { voice?: boolean }) => Promise<void>;
  /** Asks for a reply again after a failed request. */
  retry: (db: SQLiteDatabase) => Promise<void>;
  /** Replaces the latest reply with a new one. */
  regenerate: (db: SQLiteDatabase, options?: { voice?: boolean }) => Promise<void>;
  /** Replaces the last user message with new text, and its reply with a new one. */
  editLast: (db: SQLiteDatabase, text: string) => Promise<void>;
  stop: () => void;
  /** Forgets the open conversation if it was deleted. */
  forget: (conversationId: number | 'all') => void;
}

/** True when the conversation ends with something the model has not answered yet. */
export function awaitsReply(messages: Message[]) {
  const last = messages[messages.length - 1];
  return last?.role === 'user' || last?.role === 'tool';
}

function toMessageInput(step: AgentStep, model: string): MessageInput {
  if (step.role === 'tool') {
    return { role: 'tool', text: '', toolCallId: step.toolCallId, toolName: step.toolName, result: step.result };
  }
  // Optional fields are left unset rather than false or empty, to keep stored messages small.
  return {
    role: 'assistant',
    text: step.text,
    model,
    reasoning: step.reasoning || undefined,
    toolCalls: step.toolCalls.length ? step.toolCalls : undefined,
    cutOff: step.cutOff || undefined,
    toolsUnsupported: step.toolsUnsupported || undefined,
  };
}

/**
 * Replaces the chat's title, first made from the opening message, with a
 * short one written by the model. Runs in the background; on any failure
 * the old title stays.
 */
async function nameConversation(db: SQLiteDatabase, conversationId: number, provider: ProviderConfig) {
  try {
    const messages = await listMessages(db, conversationId);
    const question = messages.find((m) => m.role === 'user')?.text;
    const answer = messages.findLast((m) => m.role === 'assistant' && m.text.trim())?.text;
    if (!question || !answer) return;
    const title = await suggestTitle(provider, question, answer);
    if (title) await renameConversation(db, conversationId, title);
  } catch {
    // Keep the title made from the first message.
  }
}

let controller: AbortController | null = null;

export const useChatStore = create<ChatState>((set, get) => {
  async function reply(db: SQLiteDatabase, conversationId: number, voice = false) {
    const provider = await activeProviderConfig();
    if (!provider) {
      set({ streaming: null, error: 'Add an AI provider in Settings to start chatting.' });
      return;
    }
    if (!provider.model) {
      set({ streaming: null, error: 'Choose a model in Settings to start chatting.' });
      return;
    }

    // Locked, anyone could be talking: only a chat started while locked, no personal context, safe tools only.
    const restricted = useLockStore.getState().restricted();
    // Locked, but Voice ID recognised the owner: everything can be read, changes need an unlock.
    const voiceTrusted = useLockStore.getState().voiceTrusted();
    if (restricted && conversationId !== get().restrictedChatId) {
      set({ streaming: null, error: 'Unlock your phone to continue this chat.' });
      return;
    }

    controller = new AbortController();
    const signal = controller.signal;
    const isOpen = () => get().conversationId === conversationId;
    let draft = { ...EMPTY_DRAFT };
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      flushTimer = null;
      if (isOpen()) set({ streaming: { ...draft } });
    };
    const save = async (input: MessageInput) => {
      // Drop any pending flush, which would briefly show the draft as empty.
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      draft = { ...EMPTY_DRAFT };
      const saved = await addMessage(db, conversationId, input);
      if (isOpen()) set((s) => ({ messages: [...s.messages, saved], streaming: s.streaming && EMPTY_DRAFT }));
    };
    set({ streaming: EMPTY_DRAFT, error: null });
    // The first answer in a chat is when it gets its real title.
    const firstExchange = get().messages.filter((m) => m.role === 'user').length === 1;
    /** The owner unlocked the phone partway: answer again with full access. */
    let answerAgain = false;

    try {
      const privacy = await loadAiPrivacy(db);
      // Private mode sends nothing personal, like the locked mode but without asking to unlock.
      const tools = withoutAreas(restricted ? LOCKED_TOOLS : privacy.privateMode ? PRIVATE_TOOLS : TOOLS, privacy.off);
      const system = restricted || privacy.privateMode
        ? systemPrompt({ voice, restricted, privateMode: privacy.privateMode, off: privacy.off })
        : await (async () => {
            const [memories, aboutUser, replyStyle, { summary }] = await Promise.all([
              listMemories(db),
              getSetting(db, 'about_user'),
              getSetting(db, 'reply_style'),
              getConversationSummary(db, conversationId),
            ]);
            return systemPrompt({ memories, instructions: { aboutUser, replyStyle }, summary, voice, voiceTrusted, off: privacy.off });
          })();
      const { finished, unlocked } = await runAgent({
        provider,
        system,
        history: await toChatHistory(get().messages),
        context: {
          db,
          conversationId,
          unlock: restricted || voiceTrusted ? () => useLockStore.getState().requestUnlock() : undefined,
        },
        tools,
        askBeforeReading: privacy.askBeforeSending,
        needsUnlock: voiceTrusted ? needsUnlockWhenVoiceTrusted : undefined,
        signal,
        onDelta: (delta) => {
          if (delta.type === 'text') draft.text += delta.text;
          else draft.reasoning += delta.text;
          flushTimer ??= setTimeout(flush, FLUSH_MS);
        },
        onStep: (step) => save(toMessageInput(step, provider.model)),
        // A confirmation answered after Stop counts as no.
        ask: async (prompt) => (await confirm(prompt.title, prompt.message, prompt.action)) && !signal.aborted,
      });
      if (unlocked) {
        answerAgain = true;
      } else {
        if (!finished && isOpen()) {
          set({ error: `Nova stopped after ${MAX_ROUNDS} rounds of tool use to avoid a loop. Ask again to carry on.` });
        }
        if (finished && firstExchange) void nameConversation(db, conversationId, provider);
        // Older messages that no longer fit go into the chat's summary, in the background.
        if (finished) void updateSummary(db, conversationId, provider);
      }
    } catch (error) {
      if (isAbortError(error)) {
        // Stopped by the user: keep whatever text arrived.
        if (draft.text.trim()) {
          await save({ role: 'assistant', text: draft.text, model: provider.model, reasoning: draft.reasoning || undefined });
        }
      } else if (isOpen()) {
        set({ error: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      if (flushTimer) clearTimeout(flushTimer);
      if (controller?.signal === signal) controller = null;
      if (isOpen()) set({ streaming: null });
    }
    // The steps taken while locked are replaced by a full answer.
    if (answerAgain && isOpen()) await get().regenerate(db, { voice });
  }

  /**
   * Deletes messages[from] and everything after it, adds `newMessage` as a
   * user message if given, and asks for a new reply.
   */
  async function redo(db: SQLiteDatabase, from: number, newMessage?: Pick<MessageInput, 'text' | 'images'>, voice = false) {
    const { conversationId, messages, streaming } = get();
    if (conversationId === null || streaming !== null || from < 0 || from > messages.length) return;
    set({ streaming: EMPTY_DRAFT, error: null });
    try {
      if (from < messages.length) await deleteMessagesFrom(db, conversationId, messages[from].id);
      const kept = messages.slice(0, from);
      if (newMessage) kept.push(await addMessage(db, conversationId, { role: 'user', ...newMessage }));
      set({ messages: kept });
    } catch (error) {
      set({ streaming: null, error: `Could not update the chat: ${error instanceof Error ? error.message : error}` });
      return;
    }
    await reply(db, conversationId, voice);
  }

  return {
    conversationId: null,
    restrictedChatId: null,
    messages: [],
    streaming: null,
    error: null,

    open: async (db, conversationId) => {
      get().stop();
      const messages = conversationId === null ? [] : await listMessages(db, conversationId);
      set({ conversationId, messages, streaming: null, error: null });
    },

    send: async (db, text, images, options) => {
      const trimmed = text.trim();
      if ((!trimmed && !images?.length) || get().streaming !== null) return;
      // Mark the request as in flight right away so a double tap cannot send twice.
      set({ streaming: EMPTY_DRAFT, error: null });
      let conversationId = get().conversationId;
      const restricted = useLockStore.getState().restricted();
      // Locked, a new chat is started rather than adding to one the owner may have open.
      if (restricted && conversationId !== get().restrictedChatId) {
        conversationId = null;
        set({ conversationId: null, messages: [] });
      }
      try {
        if (conversationId === null) {
          conversationId = await createConversation(db, titleFrom(trimmed || 'Photo'));
          set(restricted ? { conversationId, restrictedChatId: conversationId } : { conversationId });
        }
        const message = await addMessage(db, conversationId, {
          role: 'user',
          text: trimmed,
          images: images?.length ? images : undefined,
        });
        set((s) => ({ messages: [...s.messages, message] }));
      } catch (error) {
        set({ streaming: null, error: `Could not save the message: ${error instanceof Error ? error.message : error}` });
        return;
      }
      await reply(db, conversationId, options?.voice);
    },

    retry: async (db) => {
      const { conversationId, messages, streaming } = get();
      if (conversationId === null || streaming !== null || !awaitsReply(messages)) return;
      set({ streaming: EMPTY_DRAFT, error: null });
      await reply(db, conversationId);
    },

    regenerate: async (db, options) => {
      // Everything after the last user message is the reply being replaced, tool steps included.
      const lastUser = get().messages.findLastIndex((m) => m.role === 'user');
      if (lastUser >= 0) await redo(db, lastUser + 1, undefined, options?.voice);
    },

    editLast: async (db, text) => {
      const trimmed = text.trim();
      const messages = get().messages;
      const lastUser = messages.findLastIndex((m) => m.role === 'user');
      if (lastUser < 0) return;
      // Editing changes the text; the message's photos stay attached.
      const images = messages[lastUser].images;
      if (trimmed || images?.length) await redo(db, lastUser, { text: trimmed, images });
    },

    stop: () => {
      controller?.abort();
      controller = null;
    },

    forget: (conversationId) => {
      if (conversationId === 'all' || get().conversationId === conversationId) {
        get().stop();
        set({ conversationId: null, messages: [], streaming: null, error: null });
      }
    },
  };
});
