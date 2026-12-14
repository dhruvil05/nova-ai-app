import { describe, expect, jest, test } from '@jest/globals';

import { chatOnDevice, NO_PHOTOS, type DeviceModel } from '@/ai/providers/device';
import type { ChatRequest, StreamDelta } from '@/ai/types';

// The on-device adapter with a fake llama.rn context: what it sends to the
// model, how streamed text and tool calls come back, and stopping.

type Result = Awaited<ReturnType<DeviceModel['completion']>>;
const RESULT: Result = { content: '', text: '', reasoning_content: '', tool_calls: [], stopped_limit: 0, context_full: false, interrupted: false };

function fakeModel(steps: { content?: string; reasoning_content?: string; token?: string }[], result: Partial<Result>) {
  const sent: Record<string, unknown>[] = [];
  const model: DeviceModel = {
    completion: jest.fn(async (params: Record<string, unknown>, onToken: Parameters<DeviceModel['completion']>[1]) => {
      sent.push(params);
      for (const step of steps) onToken({ token: step.token ?? '', ...step });
      return { ...RESULT, ...result };
    }),
    stopCompletion: jest.fn(async () => {}),
  };
  return { model, sent };
}

function request(overrides: Partial<ChatRequest> = {}): ChatRequest & { deltas: StreamDelta[] } {
  const deltas: StreamDelta[] = [];
  return {
    provider: { kind: 'device', baseUrl: '', apiKey: '', model: 'test.gguf' },
    system: 'You are Nova.',
    messages: [{ role: 'user', content: 'Hi' }],
    onDelta: (d) => deltas.push(d),
    deltas,
    ...overrides,
  };
}

describe('chatOnDevice', () => {
  test('streams only the new part of the parsed reply', async () => {
    const { model, sent } = fakeModel([{ content: 'Hel' }, { content: 'Hello' }, { content: 'Hello!' }], { content: 'Hello!' });
    const req = request();
    const result = await chatOnDevice(model, req);

    expect(req.deltas.map((d) => d.text).join('')).toBe('Hello!');
    expect(result).toMatchObject({ text: 'Hello!', toolCalls: [], stopReason: 'end' });
    expect(sent[0].messages).toEqual([
      { role: 'system', content: 'You are Nova.' },
      { role: 'user', content: 'Hi' },
    ]);
    expect(sent[0].tools).toBeUndefined();
  });

  test('sends tools in OpenAI form and returns tool calls', async () => {
    const { model, sent } = fakeModel([], {
      tool_calls: [{ function: { name: 'create_note', arguments: '{"title":"Milk"}' } }],
    });
    const result = await chatOnDevice(
      model,
      request({ tools: [{ name: 'create_note', description: 'Make a note', inputSchema: { type: 'object' } }] })
    );

    expect(sent[0]).toMatchObject({
      tool_choice: 'auto',
      jinja: true,
      tools: [{ type: 'function', function: { name: 'create_note', description: 'Make a note', parameters: { type: 'object' } } }],
    });
    expect(result.stopReason).toBe('tool_use');
    expect(result.toolCalls).toEqual([{ id: expect.any(String), name: 'create_note', input: { title: 'Milk' } }]);
  });

  test('passes earlier tool calls and results back to the model', async () => {
    const { model, sent } = fakeModel([], { content: 'Done' });
    await chatOnDevice(
      model,
      request({
        tools: [{ name: 'create_note', description: '', inputSchema: {} }],
        messages: [
          { role: 'user', content: 'Note milk' },
          { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'create_note', input: { title: 'Milk' } }] },
          { role: 'tool', toolCallId: 'c1', name: 'create_note', content: '{"ok":true}' },
        ],
      })
    );
    const messages = sent[0].messages as Record<string, unknown>[];
    expect(messages[2]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'c1', function: { name: 'create_note' } }] });
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"ok":true}' });
  });

  test('a reply cut off by the length limit says so', async () => {
    const { model } = fakeModel([], { content: 'Long…', stopped_limit: 1 });
    expect((await chatOnDevice(model, request())).stopReason).toBe('length');
  });

  test('refuses a photo in the newest message but drops older photos', async () => {
    const image = { mimeType: 'image/jpeg', base64: 'AAAA' };
    const { model, sent } = fakeModel([], { content: 'ok' });
    await expect(chatOnDevice(model, request({ messages: [{ role: 'user', content: 'What is this?', images: [image] }] }))).rejects.toThrow(NO_PHOTOS);

    await chatOnDevice(
      model,
      request({
        messages: [
          { role: 'user', content: 'Old photo', images: [image] },
          { role: 'assistant', content: 'A cat' },
          { role: 'user', content: 'Thanks' },
        ],
      })
    );
    expect((sent[0].messages as Record<string, unknown>[])[1]).toEqual({ role: 'user', content: 'Old photo' });
  });

  test('Stop interrupts the model and ends as an abort', async () => {
    const controller = new AbortController();
    const { model } = fakeModel([], { content: 'Hal', interrupted: true });
    (model.completion as jest.Mock).mockImplementationOnce(async () => {
      controller.abort();
      return { ...RESULT, content: 'Hal', interrupted: true };
    });
    await expect(chatOnDevice(model, request({ signal: controller.signal }))).rejects.toMatchObject({ name: 'AbortError' });
    expect(model.stopCompletion).toHaveBeenCalled();
  });
});
