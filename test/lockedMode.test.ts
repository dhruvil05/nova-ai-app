import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { runAgent } from '@/ai/agent';
import { chat, type ChatRequest, type ChatResult, type ToolCall } from '@/ai/llm';
import { systemPrompt } from '@/ai/prompt';
import { executeTool, LOCKED_TOOLS, TOOLS } from '@/ai/tools';
import { UNLOCK_TOOL } from '@/ai/tools/unlock';
import { createConversation, addMessage, listMessages } from '@/db/conversationsRepo';
import { addMemory } from '@/db/memoriesRepo';
import { migrate } from '@/db/migrate';
import { createNote, getNote } from '@/db/notesRepo';
import { setSetting } from '@/db/settingsRepo';
import { useChatStore } from '@/store/chatStore';
import { useLockStore } from '@/store/lockStore';

import { openTestDatabase } from './sqlite';

// While the phone is locked, anyone holding it could be talking to Nova
// after the wake word. These tests check what the AI is given and can do
// then, and that unlocking answers the request again with full access.

jest.mock('@/ai/llm', () => ({
  ...jest.requireActual<typeof import('@/ai/llm')>('@/ai/llm'),
  chat: jest.fn(),
}));
const fakeChat = jest.mocked(chat);

const PROVIDER = { kind: 'openai' as const, baseUrl: 'http://test.invalid/v1', apiKey: '', model: 'fake' };
jest.mock('@/store/providerStore', () => ({
  activeProviderConfig: async () => ({ kind: 'openai', baseUrl: 'http://test.invalid/v1', apiKey: '', model: 'fake' }),
}));
// Titles and summaries make their own model calls; they're tested elsewhere.
jest.mock('@/ai/title', () => ({ suggestTitle: async () => null }));
jest.mock('@/ai/summary', () => ({ updateSummary: async () => {} }));
// With a search key saved, so every tool is on offer.
jest.mock('@/lib/secrets', () => ({ getSearchKey: async () => 'test-key' }));
jest.mock('@/lib/confirm', () => ({ confirm: async () => true }));

const reply = (text: string, toolCalls: ToolCall[] = []): ChatResult => ({
  text,
  reasoning: '',
  toolCalls,
  stopReason: toolCalls.length ? 'tool_use' : 'end',
});
const call = (name: string, input: Record<string, unknown> = {}): ToolCall => ({ id: `call_${name}`, name, input });

let db: SQLiteDatabase;
let requests: ChatRequest[];

/** The fake model answers with these replies, in order, and records each request. */
function script(...replies: ChatResult[]) {
  fakeChat.mockImplementation(async (request: ChatRequest) => {
    requests.push({ ...request, messages: request.messages.map((m) => ({ ...m })) });
    return replies[Math.min(requests.length - 1, replies.length - 1)];
  });
}

const toolNames = (request: ChatRequest) => (request.tools ?? []).map((t) => t.name).sort();

let unlockAnswer = true;
let unlockAsked = 0;

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  requests = [];
  fakeChat.mockReset();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  unlockAnswer = true;
  unlockAsked = 0;
  useLockStore.setState({
    locked: false,
    unlocking: false,
    requestUnlock: async () => {
      unlockAsked++;
      if (unlockAnswer) useLockStore.setState({ locked: false });
      return unlockAnswer;
    },
  });
  useChatStore.setState({ conversationId: null, restrictedChatId: null, messages: [], streaming: null, error: null });
});

describe('what the AI may use while the phone is locked', () => {
  test('only tools that read nothing private and change nothing already there, plus ask_to_unlock', () => {
    expect(LOCKED_TOOLS.map((t) => t.name).sort()).toEqual(
      ['ask_to_unlock', 'control_playback', 'create_note', 'now_playing', 'play_music', 'search_music', 'set_reminder', 'web_search'].sort()
    );
    // Every tool that reads or changes the user's things stays out.
    for (const name of ['search_notes', 'get_note', 'update_note', 'delete_note', 'list_files', 'read_file', 'search_file', 'save_file', 'search_chats', 'remember', 'forget', 'list_reminders', 'cancel_reminder']) {
      expect(LOCKED_TOOLS.some((t) => t.name === name)).toBe(false);
      expect(TOOLS.some((t) => t.name === name)).toBe(true);
    }
  });

  test('a call to a tool that wasn’t offered is refused, even if the model names it', async () => {
    const note = await createNote(db, { title: 'Bank PIN', body: '4321', createdBy: 'user' });
    const result = await executeTool(call('get_note', { id: note.id }), { db, conversationId: 1 }, async () => true, LOCKED_TOOLS);
    expect(result).toEqual({ error: 'There is no tool called "get_note".' });
  });

  test('the locked prompt has no memories, custom instructions or chat summary', () => {
    const full = systemPrompt({
      memories: [{ id: 1, text: 'Wife is called Priya', createdAt: 0 }],
      instructions: { aboutUser: 'I live in Ahmedabad', replyStyle: 'Be brief' },
      summary: 'Talked about the loan',
    });
    expect(full).toMatch(/Priya/);
    const locked = systemPrompt({
      memories: [{ id: 1, text: 'Wife is called Priya', createdAt: 0 }],
      instructions: { aboutUser: 'I live in Ahmedabad', replyStyle: 'Be brief' },
      summary: 'Talked about the loan',
      restricted: true,
    });
    expect(locked).not.toMatch(/Priya|Ahmedabad|Be brief|loan/);
    expect(locked).toMatch(/ask_to_unlock/);
  });

  test('the agent stops once the owner unlocks, so the request can be answered again', async () => {
    script(reply('', [call(UNLOCK_TOOL)]), reply('should not be asked'));
    const outcome = await runAgent({
      provider: PROVIDER,
      system: 'test',
      history: [{ role: 'user', content: 'read my bank note' }],
      context: { db, conversationId: 1, unlock: async () => true },
      tools: LOCKED_TOOLS,
      signal: new AbortController().signal,
      onDelta: () => {},
      onStep: async () => {},
      ask: async () => true,
    });
    expect(outcome).toEqual({ finished: true, unlocked: true });
    expect(requests).toHaveLength(1);
  });
});

describe('talking to Nova while the phone is locked', () => {
  async function ownersChat() {
    await addMemory(db, 'Wife is called Priya');
    await setSetting(db, 'about_user', 'I live in Ahmedabad');
    const id = await createConversation(db, 'Loan');
    await addMessage(db, id, { role: 'user', text: 'My loan account is 998877' });
    await addMessage(db, id, { role: 'assistant', text: 'Noted.' });
    await useChatStore.getState().open(db, id);
    return id;
  }

  test('starts a new chat with no personal context and only the locked tools', async () => {
    const owners = await ownersChat();
    useLockStore.setState({ locked: true });
    script(reply('Playing some music.'));

    await useChatStore.getState().send(db, 'play some music', undefined, { voice: true });

    const { conversationId, restrictedChatId } = useChatStore.getState();
    expect(conversationId).not.toBe(owners);
    expect(restrictedChatId).toBe(conversationId);
    const [request] = requests;
    // Nothing from the owner's open chat, memories or custom instructions.
    expect(request.messages).toEqual([{ role: 'user', content: 'play some music' }]);
    expect(request.system).not.toMatch(/Priya|Ahmedabad/);
    expect(toolNames(request)).toEqual(LOCKED_TOOLS.map((t) => t.name).sort());
    // The owner's chat is untouched.
    expect(await listMessages(db, owners)).toHaveLength(2);
  });

  test('the owner’s other chats can’t be continued while locked', async () => {
    const owners = await ownersChat();
    useLockStore.setState({ locked: true });
    // Reopening an old chat while locked, then asking for a new answer, is refused.
    await useChatStore.getState().open(db, owners);
    script(reply('should not be asked'));
    await useChatStore.getState().regenerate(db);
    expect(requests).toHaveLength(0);
    expect(useChatStore.getState().error).toMatch(/Unlock your phone/);
  });

  test('a private request asks to unlock, then is answered again with full access', async () => {
    await ownersChat();
    await createNote(db, { title: 'Bank PIN', body: '4321', createdBy: 'user' });
    useLockStore.setState({ locked: true });
    script(
      reply('', [call(UNLOCK_TOOL)]),
      // After unlocking: the full answer, with every tool and the personal context.
      reply('', [call('search_notes', { query: 'bank' })]),
      reply('Your bank note says 4321.')
    );

    await useChatStore.getState().send(db, 'what is in my bank note', undefined, { voice: true });

    expect(unlockAsked).toBe(1);
    const [locked, full] = requests;
    expect(toolNames(locked)).toEqual(LOCKED_TOOLS.map((t) => t.name).sort());
    expect(toolNames(full)).toEqual(TOOLS.map((t) => t.name).sort());
    expect(full.system).toMatch(/Priya/);
    // The locked attempt was replaced: the chat holds the question and the full answer only.
    const messages = useChatStore.getState().messages;
    expect(messages.filter((m) => m.toolName === UNLOCK_TOOL)).toHaveLength(0);
    expect(messages.at(-1)?.text).toBe('Your bank note says 4321.');
  });

  test('if the phone stays locked, nothing private is read', async () => {
    unlockAnswer = false;
    useLockStore.setState({ locked: true });
    script(reply('', [call(UNLOCK_TOOL)]), reply('Unlock your phone and ask again.'));

    await useChatStore.getState().send(db, 'what is in my bank note', undefined, { voice: true });

    expect(requests).toHaveLength(2);
    expect(toolNames(requests[1])).toEqual(LOCKED_TOOLS.map((t) => t.name).sort());
    expect(useChatStore.getState().messages.at(-1)?.text).toBe('Unlock your phone and ask again.');
  });

  test('unlocked, Nova works as before: the open chat, memories and every tool', async () => {
    const owners = await ownersChat();
    script(reply('Hi!'));
    await useChatStore.getState().send(db, 'hello');
    expect(useChatStore.getState().conversationId).toBe(owners);
    expect(requests[0].system).toMatch(/Priya/);
    expect(toolNames(requests[0])).toEqual(TOOLS.map((t) => t.name).sort());
  });
});

describe('locked, after Nova recognised the owner’s voice', () => {
  async function ownersChat() {
    await addMemory(db, 'Wife is called Priya');
    const id = await createConversation(db, 'Shopping');
    await useChatStore.getState().open(db, id);
    return id;
  }
  const trustVoice = () => useLockStore.setState({ locked: true, trustedUntil: Date.now() + 60_000 });

  test('the open chat, memories and every tool are used, and reading asks for nothing', async () => {
    const owners = await ownersChat();
    const note = await createNote(db, { title: 'Shopping', body: 'milk', createdBy: 'user' });
    trustVoice();
    script(reply('', [call('get_note', { id: note.id })]), reply('Your list says milk.'));

    await useChatStore.getState().send(db, 'what is on my shopping list', undefined, { voice: true });

    expect(useChatStore.getState().conversationId).toBe(owners);
    expect(requests[0].system).toMatch(/Priya/);
    expect(toolNames(requests[0])).toEqual(TOOLS.map((t) => t.name).sort());
    expect(unlockAsked).toBe(0);
    expect(useChatStore.getState().messages.at(-1)?.text).toBe('Your list says milk.');
  });

  test('changing a note asks to unlock first; if it stays locked, nothing changes', async () => {
    await ownersChat();
    const note = await createNote(db, { title: 'Shopping', body: 'milk', createdBy: 'user' });
    trustVoice();
    unlockAnswer = false;
    script(reply('', [call('update_note', { id: note.id, append: 'eggs' })]), reply('Unlock to change it.'));

    await useChatStore.getState().send(db, 'add eggs to my list', undefined, { voice: true });

    expect(unlockAsked).toBe(1);
    expect((await getNote(db, note.id, { includePrivate: true }))?.body).toBe('milk');
  });

  test('changing a note after the owner unlocks goes ahead', async () => {
    await ownersChat();
    const note = await createNote(db, { title: 'Shopping', body: 'milk', createdBy: 'user' });
    trustVoice();
    script(reply('', [call('update_note', { id: note.id, append: 'eggs' })]), reply('Added eggs.'));

    await useChatStore.getState().send(db, 'add eggs to my list', undefined, { voice: true });

    expect(unlockAsked).toBe(1);
    expect((await getNote(db, note.id, { includePrivate: true }))?.body).toBe('milk\neggs');
  });

  test('once the trust runs out, Nova is back to the locked chat and tools', async () => {
    const owners = await ownersChat();
    useLockStore.setState({ locked: true, trustedUntil: Date.now() - 1 });
    script(reply('Hi.'));
    await useChatStore.getState().send(db, 'hello', undefined, { voice: true });
    expect(useChatStore.getState().conversationId).not.toBe(owners);
    expect(toolNames(requests[0])).toEqual(LOCKED_TOOLS.map((t) => t.name).sort());
  });
});
