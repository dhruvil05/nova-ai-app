import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { chat, type ChatRequest, type ChatResult, type ToolCall } from '@/ai/llm';
import { DEFAULT_PRIVACY, hideNumbers, listAiLog, requestGuard, saveAiPrivacy, type AiPrivacy } from '@/ai/privacy';
import { executeTool, PRIVATE_TOOLS, TOOLS, withoutAreas } from '@/ai/tools';
import { createConversation } from '@/db/conversationsRepo';
import { addFile, setFileHiddenFromAi } from '@/db/filesRepo';
import { addMemory } from '@/db/memoriesRepo';
import { migrate } from '@/db/migrate';
import { createNote } from '@/db/notesRepo';
import { confirm } from '@/lib/confirm';
import { useChatStore } from '@/store/chatStore';
import { useLockStore } from '@/store/lockStore';

import { openTestDatabase } from './sqlite';

// What the user can keep from the AI, and what's checked or masked before
// anything leaves the phone.

jest.mock('@/ai/llm', () => ({
  ...jest.requireActual<typeof import('@/ai/llm')>('@/ai/llm'),
  chat: jest.fn(),
}));
const fakeChat = jest.mocked(chat);
jest.mock('@/store/providerStore', () => ({
  activeProviderConfig: async () => ({ kind: 'openai', baseUrl: 'https://api.test.invalid/v1', apiKey: '', model: 'fake' }),
}));
jest.mock('@/ai/title', () => ({ suggestTitle: async () => null }));
jest.mock('@/ai/summary', () => ({ updateSummary: async () => {} }));
let mockSearchKey = '';
jest.mock('@/lib/secrets', () => ({ getSearchKey: async () => mockSearchKey }));
jest.mock('@/lib/confirm', () => ({ confirm: jest.fn(async () => true) }));
const fakeConfirm = jest.mocked(confirm);

const reply = (text: string, toolCalls: ToolCall[] = []): ChatResult => ({
  text,
  reasoning: '',
  toolCalls,
  stopReason: toolCalls.length ? 'tool_use' : 'end',
});
const call = (name: string, input: Record<string, unknown> = {}): ToolCall => ({ id: `call_${name}`, name, input });

let db: SQLiteDatabase;
let requests: ChatRequest[];

function script(...replies: ChatResult[]) {
  fakeChat.mockImplementation(async (request: ChatRequest) => {
    requests.push({ ...request, messages: request.messages.map((m) => ({ ...m })) });
    return replies[Math.min(requests.length - 1, replies.length - 1)];
  });
}
const toolNames = (request: ChatRequest) => (request.tools ?? []).map((t) => t.name).sort();
const privacy = (changes: Partial<AiPrivacy>) => saveAiPrivacy(db, { ...DEFAULT_PRIVACY, ...changes });

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  requests = [];
  fakeChat.mockReset();
  fakeConfirm.mockReset();
  fakeConfirm.mockImplementation(async () => true);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  useLockStore.setState({ locked: false, trustedUntil: 0 });
  useChatStore.setState({ conversationId: null, restrictedChatId: null, messages: [], streaming: null, error: null });
  await addMemory(db, 'Wife is called Priya');
  await useChatStore.getState().open(db, await createConversation(db, 'Test'));
});

describe('hiding sensitive numbers', () => {
  test('cards, Aadhaar, bank accounts and PAN are masked; dates, amounts and OTPs are not', () => {
    expect(hideNumbers('Card 4111 1111 1111 1234, Aadhaar 1234-5678-9012, account 998877001122, PAN ABCDE1234F')).toBe(
      'Card ••••1234, Aadhaar ••••9012, account ••••1122, PAN [PAN hidden]'
    );
    expect(hideNumbers('On 2026-12-07 at 18:30 pay ₹1,00,000, OTP 482913')).toBe('On 2026-12-07 at 18:30 pay ₹1,00,000, OTP 482913');
  });

  test('every request is masked and logged before it leaves, except what the user typed', async () => {
    const guard = requestGuard(db);
    const request: ChatRequest = {
      provider: { kind: 'openai', baseUrl: 'https://user:key@api.test.invalid/v1', apiKey: 'k', model: 'm1' },
      system: 'Remember: account 998877001122',
      messages: [
        { role: 'user', content: 'my card is 4111111111111234' },
        { role: 'tool', toolCallId: 'a', name: 'get_note', content: '{"body":"Aadhaar 1234 5678 9012"}' },
      ],
      onDelta: () => {},
      keepUserText: true,
    };
    const sent = await guard(request);
    expect(sent.system).toBe('Remember: account ••••1122');
    expect(sent.messages[0].content).toBe('my card is 4111111111111234');
    expect(sent.messages[1].content).toBe('{"body":"Aadhaar ••••9012"}');
    // A summary request's "user" message is a transcript, not typed: masked too.
    expect((await guard({ ...request, keepUserText: false })).messages[0].content).toBe('my card is ••••1234');

    const [latest] = await listAiLog(db);
    expect(latest).toMatchObject({ host: 'api.test.invalid', model: 'm1', detail: '2 messages · results of get_note' });

    await privacy({ hideNumbers: false });
    expect((await guard(request)).system).toBe('Remember: account 998877001122');
    expect(await listAiLog(db)).toHaveLength(3);
  });
});

describe('what Nova’s AI can use', () => {
  test('an area turned off: its tools are not offered and the AI is told', async () => {
    await privacy({ off: ['notes', 'memories'] });
    script(reply('Hi.'));
    await useChatStore.getState().send(db, 'hello');
    const [request] = requests;
    expect(toolNames(request).some((n) => /note|remember|forget/.test(n))).toBe(false);
    expect(toolNames(request)).toContain('read_file');
    expect(request.system).not.toMatch(/Priya/);
    expect(request.system).toMatch(/kept these from you: Notes, Memories/);
  });

  test('private mode: no personal context and nothing that reads or changes the user’s things', async () => {
    await privacy({ privateMode: true });
    script(reply('Hi.'));
    await useChatStore.getState().send(db, 'hello');
    const [request] = requests;
    expect(toolNames(request)).toEqual(withoutAreas(PRIVATE_TOOLS, ['web']).map((t) => t.name).sort());
    expect(request.system).not.toMatch(/Priya/);
    expect(request.system).toMatch(/private mode/);
  });

  test('by default everything is offered, except web search until it has a key', async () => {
    script(reply('Hi.'));
    await useChatStore.getState().send(db, 'hello');
    expect(toolNames(requests[0])).toEqual(withoutAreas(TOOLS, ['web']).map((t) => t.name).sort());
    expect(requests[0].system).toMatch(/Priya/);
  });

  test('with a search key, web search is offered until it’s turned off', async () => {
    mockSearchKey = 'test-key';
    script(reply('Hi.'));
    await useChatStore.getState().send(db, 'hello');
    await privacy({ off: ['web'] });
    await useChatStore.getState().send(db, 'hello again');
    mockSearchKey = '';
    expect(toolNames(requests[0])).toContain('web_search');
    expect(requests[0].system).toMatch(/web_search/);
    expect(toolNames(requests[1])).not.toContain('web_search');
    expect(requests[1].system).toMatch(/kept these from you: Web search/);
  });

  test('ask before sending: a no means the note is never read or sent', async () => {
    await privacy({ askBeforeSending: true });
    const note = await createNote(db, { title: 'Bank', body: 'PIN 4321', createdBy: 'user' });
    fakeConfirm.mockImplementation(async () => false);
    script(reply('', [call('get_note', { id: note.id })]), reply('Okay.'));
    await useChatStore.getState().send(db, 'read my bank note');
    expect(fakeConfirm).toHaveBeenCalledWith('Send to AI?', expect.any(String), 'Send');
    const sent = JSON.stringify(requests[1].messages);
    expect(sent).not.toMatch(/4321/);
    expect(sent).toMatch(/chose not to share/);
  });

  test('ask before sending doesn’t ask for music', async () => {
    const result = await executeTool(call('now_playing'), { db, conversationId: 1 }, async () => false, TOOLS, undefined, true);
    expect(result.declined).toBeUndefined();
  });

  test('a file hidden from the AI can’t be listed or read', async () => {
    const file = await addFile(db, { name: 'salary.txt', uri: 'file:///salary.txt', text: 'CTC 24 lakh' });
    await setFileHiddenFromAi(db, file.id, true);
    const context = { db, conversationId: 1 };
    const listed = await executeTool(call('list_files', { query: 'salary' }), context, async () => true);
    expect(listed.count).toBe(0);
    const read = await executeTool(call('read_file', { id: file.id }), context, async () => true);
    expect(read.error).toMatch(/no file/);
  });
});
