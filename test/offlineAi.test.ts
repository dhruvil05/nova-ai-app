import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { chat, LlmError, type ChatRequest, type ChatResult } from '@/ai/llm';
import { systemPrompt } from '@/ai/prompt';
import { warmUpDevice, type DeviceModel } from '@/ai/providers/device';
import { TOOLS } from '@/ai/tools';
import { migrate } from '@/db/migrate';
import { setSetting } from '@/db/settingsRepo';
import { useChatStore } from '@/store/chatStore';

import { openTestDatabase } from './sqlite';

// Phone models: a prompt that stays the same between messages (so llama.cpp
// reuses its reading), warm-up, and answering with the phone model when
// the online provider can't be reached.

jest.mock('@/ai/llm', () => ({
  ...jest.requireActual<typeof import('@/ai/llm')>('@/ai/llm'),
  chat: jest.fn(),
}));
const fakeChat = jest.mocked(chat);

let mockActive: { kind: string; baseUrl: string; apiKey: string; model: string };
jest.mock('@/store/providerStore', () => ({
  activeProviderConfig: async () => mockActive,
  useProviderStore: {
    getState: () => ({ providers: [{ id: 2, name: 'On this phone', presetId: 'phone', kind: 'device', baseUrl: '', model: 'Qwen3-1.7B-Q4_K_M.gguf', createdAt: 0 }] }),
  },
}));
jest.mock('@/ai/title', () => ({ suggestTitle: async () => null }));
jest.mock('@/ai/summary', () => ({ updateSummary: async () => {} }));

const ONLINE = { kind: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: '', model: 'gpt' };
const PHONE = { kind: 'device', baseUrl: '', apiKey: '', model: 'Qwen3-1.7B-Q4_K_M.gguf' };
const answer: ChatResult = { text: 'Hello', reasoning: '', toolCalls: [], stopReason: 'end' };

let db: SQLiteDatabase;
let requests: ChatRequest[];

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  requests = [];
  fakeChat.mockReset();
  useChatStore.setState({ conversationId: null, messages: [], streaming: null, error: null });
});

const lastUserText = (request: ChatRequest) => request.messages.findLast((m) => m.role === 'user')!.content;

describe('phone models', () => {
  test('get the time in the newest message, not in the system prompt', async () => {
    mockActive = PHONE;
    fakeChat.mockImplementation(async (request) => (requests.push(request), answer));
    await useChatStore.getState().send(db, 'What time is it?');

    expect(requests[0].provider.kind).toBe('device');
    expect(requests[0].system).not.toMatch(/It is now/);
    expect(lastUserText(requests[0])).toMatch(/^What time is it\?\n\n\(It is now .+\)$/);
    // Only sent, never saved.
    expect(useChatStore.getState().messages[0].text).toBe('What time is it?');
  });

  test('online models keep the time in the system prompt', async () => {
    mockActive = ONLINE;
    fakeChat.mockImplementation(async (request) => (requests.push(request), answer));
    await useChatStore.getState().send(db, 'Hi');
    expect(requests[0].system).toMatch(/It is now/);
    expect(lastUserText(requests[0])).toBe('Hi');
  });

  test('the prompt without the time is the same a minute later', () => {
    const a = systemPrompt({ withTime: false, now: new Date(2026, 11, 14, 10, 0) });
    const b = systemPrompt({ withTime: false, now: new Date(2026, 11, 14, 10, 1) });
    expect(a).toBe(b);
  });

  test('warm-up sends the same system prompt and tools as a chat', async () => {
    const sent: Record<string, unknown>[] = [];
    const model = { completion: async (params: Record<string, unknown>) => (sent.push(params), {}), stopCompletion: async () => {} };
    await warmUpDevice(model as unknown as DeviceModel, 'You are Nova.', TOOLS);
    expect(sent[0]).toMatchObject({ n_predict: 1, jinja: true, messages: [{ role: 'system', content: 'You are Nova.' }, { role: 'user' }] });
    expect((sent[0].tools as unknown[]).length).toBe(TOOLS.length);
  });
});

describe('no internet', () => {
  const unreachable = () => new LlmError('Could not reach api.example.com.', undefined, true);

  test('answers with the phone model when the user turned that on', async () => {
    mockActive = ONLINE;
    await setSetting(db, 'offline_fallback', '1');
    fakeChat.mockImplementation(async (request) => {
      requests.push(request);
      if (request.provider.kind !== 'device') throw unreachable();
      return answer;
    });
    await useChatStore.getState().send(db, 'Hi');

    expect(requests.map((r) => r.provider.kind)).toEqual(['openai', 'device']);
    expect(requests[1].provider.model).toBe(PHONE.model);
    expect(useChatStore.getState().error).toBeNull();
    expect(useChatStore.getState().messages.at(-1)).toMatchObject({ role: 'assistant', text: 'Hello', model: PHONE.model });
  });

  test('shows the error when the setting is off', async () => {
    mockActive = ONLINE;
    fakeChat.mockImplementation(async (request) => {
      requests.push(request);
      throw unreachable();
    });
    await useChatStore.getState().send(db, 'Hi');
    expect(requests).toHaveLength(1);
    expect(useChatStore.getState().error).toMatch(/Could not reach/);
  });

  test('other errors, such as a wrong API key, are not retried on the phone', async () => {
    mockActive = ONLINE;
    await setSetting(db, 'offline_fallback', '1');
    fakeChat.mockImplementation(async (request) => {
      requests.push(request);
      throw new LlmError('Request failed (401). Check the API key.', 401);
    });
    await useChatStore.getState().send(db, 'Hi');
    expect(requests).toHaveLength(1);
    expect(useChatStore.getState().error).toMatch(/401/);
  });
});
