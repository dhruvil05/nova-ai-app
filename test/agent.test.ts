import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { MAX_ROUNDS, runAgent, type AgentStep } from '@/ai/agent';
import { chat, type ChatMessage, type ChatRequest, type ChatResult, type ToolCall } from '@/ai/llm';
import { migrate } from '@/db/migrate';
import { listNotes } from '@/db/notesRepo';

import { openTestDatabase } from './sqlite';

// The agent loop (spec §8.1) with a scripted fake model in place of chat():
// the real loop, real tools and real database, no network.
jest.mock('@/ai/llm', () => ({
  ...jest.requireActual<typeof import('@/ai/llm')>('@/ai/llm'),
  chat: jest.fn(),
}));
const fakeChat = jest.mocked(chat);

const PROVIDER = { kind: 'openai' as const, baseUrl: 'http://test.invalid/v1', apiKey: '', model: 'fake' };

/** A reply from the fake model. */
const reply = (text: string, toolCalls: ToolCall[] = [], stopReason: ChatResult['stopReason'] = toolCalls.length ? 'tool_use' : 'end'): ChatResult => ({
  text,
  reasoning: '',
  toolCalls,
  stopReason,
});
const call = (name: string, input: Record<string, unknown>, id = `call_${name}`): ToolCall => ({ id, name, input });

let db: SQLiteDatabase;
/** The messages each chat() call was given, copied at the time (the loop keeps adding to the array). */
let sent: ChatMessage[][];

/** Makes the fake model answer with these replies, in order. */
function script(...replies: ChatResult[]) {
  fakeChat.mockImplementation(async (request: ChatRequest) => {
    sent.push(request.messages.map((m) => ({ ...m })));
    const next = replies[Math.min(sent.length - 1, replies.length - 1)];
    return next;
  });
}

async function run({ signal = new AbortController().signal, ask = async () => true } = {}) {
  const steps: AgentStep[] = [];
  const outcome = await runAgent({
    provider: PROVIDER,
    system: 'test',
    history: [{ role: 'user', content: 'hello' }],
    context: { db, conversationId: 1 },
    signal,
    onDelta: () => {},
    onStep: async (step) => {
      steps.push(step);
    },
    ask,
  });
  return { outcome, steps };
}

beforeEach(async () => {
  db = openTestDatabase();
  await migrate(db);
  sent = [];
  fakeChat.mockReset();
  // Tool calls are logged in development; keep test output clean.
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe('the agent loop', () => {
  test('runs a tool, sends its result back, and finishes with the answer', async () => {
    script(reply('', [call('create_note', { title: 'Electricity bill', body: 'Due on the 15th' })]), reply('Saved it.'));
    const { outcome, steps } = await run();

    expect(outcome).toEqual({ finished: true });
    expect(steps.map((s) => s.role)).toEqual(['assistant', 'tool', 'assistant']);
    expect((await listNotes(db, { includePrivate: false })).map((n) => n.title)).toEqual(['Electricity bill']);

    // The second request carries the call and its result.
    const [, second] = sent;
    expect(second.at(-2)).toMatchObject({ role: 'assistant', toolCalls: [{ name: 'create_note' }] });
    expect(second.at(-1)).toMatchObject({ role: 'tool', toolCallId: 'call_create_note', name: 'create_note' });
    expect(JSON.parse((second.at(-1) as { content: string }).content)).toMatchObject({ created: true });
  });

  test(`stops after ${MAX_ROUNDS} rounds when the model keeps calling tools`, async () => {
    script(reply('', [call('search_notes', { query: 'loop' })]));
    const { outcome } = await run();
    expect(outcome).toEqual({ finished: false });
    expect(fakeChat).toHaveBeenCalledTimes(MAX_ROUNDS);
  });

  test('reports an unknown tool to the model instead of failing', async () => {
    script(reply('', [call('launch_rocket', {})]), reply('I cannot do that.'));
    const { outcome, steps } = await run();
    expect(outcome).toEqual({ finished: true });
    expect(steps[1]).toMatchObject({ role: 'tool', result: { error: expect.stringContaining('launch_rocket') } });
  });

  test('never runs tool calls from a reply that was cut off', async () => {
    script(reply('Partial answer', [call('create_note', { title: 'Half', body: '' })], 'length'));
    const { outcome, steps } = await run();
    expect(outcome).toEqual({ finished: true });
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ role: 'assistant', cutOff: true, toolCalls: [] });
    expect(await listNotes(db, { includePrivate: false })).toHaveLength(0);
  });

  test('treats an empty reply as an error', async () => {
    script(reply('   '));
    await expect(run()).rejects.toThrow('empty reply');
  });

  test('stops before running tools once the user pressed Stop', async () => {
    const controller = new AbortController();
    script(reply('', [call('create_note', { title: 'Too late', body: '' })]));
    fakeChat.mockImplementationOnce(async () => {
      controller.abort();
      return reply('', [call('create_note', { title: 'Too late', body: '' })]);
    });
    await expect(run({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(await listNotes(db, { includePrivate: false })).toHaveLength(0);
  });
});
