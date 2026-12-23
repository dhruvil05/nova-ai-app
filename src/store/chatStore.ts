import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import { MAX_ROUNDS, runAgent, type AgentStep } from '@/ai/agent';
import { isAbortError, LlmError, type ProviderConfig, type ChatMessage } from '@/ai/llm';
import { toChatHistory } from '@/ai/history';
import { systemPrompt, timeNote } from '@/ai/prompt';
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
import { deviceModelPath } from '@/services/deviceModels';
import { warmUpDeviceModel } from '@/ai/deviceEngine';
import { confirm } from '@/lib/confirm';
import { getSearchKey } from '@/lib/secrets';
import type { ImageAttachment } from '@/services/attachments';

import { useLockStore } from './lockStore';
import { activeProviderConfig, useProviderStore } from './providerStore';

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
  /** A message to start with, such as something shared from another app; it's sent only when the user sends it. */
  draft: { id: number; text: string; images: ImageAttachment[] } | null;
  /** Opens a new chat with a message ready in the box. */
  startDraft: (db: SQLiteDatabase, draft: { text: string; images: ImageAttachment[] }) => Promise<void>;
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
  /** With a model on the phone active, loads it and reads the prompt before the user sends anything. */
  warmUp: (db: SQLiteDatabase, model: string, conversationId: number | null) => void;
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

/**
 * The system prompt and tools for a reply. Locked or in private mode, nothing
 * personal is included. For a model on the phone the time is left out
 * (see withTimeNote), so the prompt stays the same and its reading is reused.
 */
async function buildPrompt(
  db: SQLiteDatabase,
  conversationId: number | null,
  { voice = false, restricted = false, voiceTrusted = false, onDevice = false }: { voice?: boolean; restricted?: boolean; voiceTrusted?: boolean; onDevice?: boolean }
) {
  const privacy = await loadAiPrivacy(db);
  // Private mode sends nothing personal, like the locked mode but without asking to unlock.
  // Web search is offered only once it's set up, so the AI doesn't try what can't work.
  const webReady = !!(await getSearchKey().catch(() => ''));
  const off = webReady ? privacy.off : [...new Set([...privacy.off, 'web' as const])];
  const tools = withoutAreas(restricted ? LOCKED_TOOLS : privacy.privateMode ? PRIVATE_TOOLS : TOOLS, off);
  const webSearch = !off.includes('web');
  const withTime = !onDevice;
  if (restricted || privacy.privateMode) {
    return { privacy, tools, system: systemPrompt({ voice, restricted, privateMode: privacy.privateMode, off: privacy.off, withTime, webSearch }) };
  }
  const [memories, aboutUser, replyStyle, summary] = await Promise.all([
    listMemories(db),
    getSetting(db, 'about_user'),
    getSetting(db, 'reply_style'),
    conversationId === null ? null : getConversationSummary(db, conversationId).then((c) => c.summary),
  ]);
  return {
    privacy,
    tools,
    system: systemPrompt({ memories, instructions: { aboutUser, replyStyle }, summary, voice, voiceTrusted, off: privacy.off, withTime, webSearch }),
  };
}

/** Adds the current time to the newest user message, for models on the phone (only in what is sent, not saved). */
export function withTimeNote(history: ChatMessage[]) {
  const i = history.findLastIndex((m) => m.role === 'user');
  const last = history[i];
  if (last?.role === 'user') history[i] = { ...last, content: `${last.content}\n\n(${timeNote()})` };
}

/** The model on the phone, if the user wants it used when the internet is unreachable. */
export async function offlineFallback(db: SQLiteDatabase, failed: ProviderConfig): Promise<ProviderConfig | null> {
  if (failed.kind === 'device' || (await getSetting(db, 'offline_fallback')) !== '1') return null;
  const phone = useProviderStore.getState().providers.find((p) => p.kind === 'device' && p.model);
  return phone ? { kind: 'device', baseUrl: '', apiKey: '', model: phone.model } : null;
}

let controller: AbortController | null = null;

export const useChatStore = create<ChatState>((set, get) => {
  async function reply(db: SQLiteDatabase, conversationId: number, voice = false, override?: ProviderConfig) {
    const provider = override ?? (await activeProviderConfig());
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
    /** No internet: the model on the phone to answer with instead, if the user wants that. */
    let fallback: ProviderConfig | null = null;

    try {
      const onDevice = provider.kind === 'device';
      const { privacy, tools, system } = await buildPrompt(db, conversationId, { voice, restricted, voiceTrusted, onDevice });
      const history = await toChatHistory(get().messages);
      if (onDevice) withTimeNote(history);
      const { finished, unlocked } = await runAgent({
        provider,
        system,
        history,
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
        // A phone model would make the next message wait for the title, so the first message stays the title.
        if (finished && firstExchange && provider.kind !== 'device') void nameConversation(db, conversationId, provider);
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
        // No internet: answered by the model on the phone after the cleanup below, if the user wants that.
        if (error instanceof LlmError && error.unreachable) fallback = await offlineFallback(db, provider);
        if (!fallback) set({ error: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      if (flushTimer) clearTimeout(flushTimer);
      if (controller?.signal === signal) controller = null;
      if (isOpen()) set({ streaming: null });
    }
    if (fallback && isOpen()) return reply(db, conversationId, voice, fallback);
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
    draft: null,

    startDraft: async (db, draft) => {
      await get().open(db, null);
      set({ draft: { id: Date.now(), ...draft } });
    },

    open: async (db, conversationId) => {
      get().stop();
      const messages = conversationId === null ? [] : await listMessages(db, conversationId);
      set({ conversationId, messages, streaming: null, error: null, draft: null });
    },

    send: async (db, text, images, options) => {
      const trimmed = text.trim();
      if ((!trimmed && !images?.length) || get().streaming !== null) return;
      // Mark the request as in flight right away so a double tap cannot send twice.
      set({ streaming: EMPTY_DRAFT, error: null, draft: null });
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

    warmUp: (db, model, conversationId) => {
      if (get().streaming) return;
      void (async () => {
        const lock = useLockStore.getState();
        const { system, tools } = await buildPrompt(db, conversationId, {
          restricted: lock.restricted(),
          voiceTrusted: lock.voiceTrusted(),
          onDevice: true,
        });
        warmUpDeviceModel(await deviceModelPath(model), system, tools);
      })().catch(() => {});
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
