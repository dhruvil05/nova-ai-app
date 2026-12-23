import { describe, expect, jest, test } from '@jest/globals';

import { MAX_SENT_IMAGES, toChatHistory } from '@/ai/history';
import type { ChatMessage, ChatRequest } from '@/ai/llm';
import * as anthropic from '@/ai/providers/anthropic';
import * as openai from '@/ai/providers/openai';
import type { Message } from '@/db/conversationsRepo';
import type { ImageAttachment } from '@/services/attachments';

// Photos read from storage come back as their file name, so tests can see which were sent.
jest.mock('@/services/attachments', () => ({
  readImageBase64: async (image: { uri: string }) => {
    if (image.uri.includes('missing')) throw new Error('gone');
    return `b64:${image.uri}`;
  },
}));

const photo = (uri: string): ImageAttachment => ({ uri, mimeType: 'image/jpeg', width: 100, height: 80 });

let nextId = 1;
const user = (text: string, images?: ImageAttachment[]): Message => ({
  id: nextId++,
  conversationId: 1,
  role: 'user',
  text,
  images,
  createdAt: 0,
});
const assistant = (text: string): Message => ({ id: nextId++, conversationId: 1, role: 'assistant', text, createdAt: 0 });

const request = (kind: 'openai' | 'anthropic', messages: ChatMessage[]): ChatRequest => ({
  provider: { kind, baseUrl: 'http://test.invalid/v1', apiKey: 'demo-key', model: 'fake' },
  system: 'sys',
  messages,
  onDelta: () => {},
});

const withPhoto: ChatMessage = { role: 'user', content: 'What is this?', images: [{ mimeType: 'image/jpeg', base64: 'AAAA' }] };
const photoOnly: ChatMessage = { role: 'user', content: '', images: [{ mimeType: 'image/png', base64: 'BBBB' }] };

describe('photo wire formats', () => {
  test('OpenAI format sends text then image_url data URIs', () => {
    const { body } = openai.buildChatRequest(request('openai', [withPhoto]));
    const turn = body.messages.find((m) => m.role === 'user');
    expect(turn?.content).toEqual([
      { type: 'text', text: 'What is this?' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
    ]);
  });

  test('OpenAI format keeps plain text messages as a string, and drops empty text beside a photo', () => {
    const { body } = openai.buildChatRequest(request('openai', [{ role: 'user', content: 'hi' }, assistant2('yo'), photoOnly]));
    const users = body.messages.filter((m) => m.role === 'user');
    expect(users[0].content).toBe('hi');
    expect(users[1].content).toEqual([{ type: 'image_url', image_url: { url: 'data:image/png;base64,BBBB' } }]);
  });

  test('Anthropic format sends base64 image blocks before the text', () => {
    const body = anthropic.buildChatRequest(request('anthropic', [withPhoto])).body;
    expect(body.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
          { type: 'text', text: 'What is this?' },
        ],
      },
    ]);
  });

  test('Anthropic format sends a photo with no text as the image alone', () => {
    const body = anthropic.buildChatRequest(request('anthropic', [photoOnly])).body;
    expect(body.messages[0].content).toEqual([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'BBBB' } }]);
  });
});

function assistant2(content: string): ChatMessage {
  return { role: 'assistant', content };
}

describe('photos in the chat history', () => {
  test(`only the newest ${MAX_SENT_IMAGES} photos are sent; older ones are mentioned`, async () => {
    const messages = [
      user('first', [photo('a.jpg'), photo('b.jpg')]),
      assistant('ok'),
      user('second', [photo('c.jpg'), photo('d.jpg'), photo('e.jpg')]),
      assistant('ok'),
      user('third', [photo('f.jpg')]),
    ];
    const history = await toChatHistory(messages);
    const sent = history.flatMap((m) => (m.role === 'user' ? (m.images ?? []).map((i) => i.base64) : []));
    expect(sent).toEqual(['b64:c.jpg', 'b64:d.jpg', 'b64:e.jpg', 'b64:f.jpg']);

    const first = history[0];
    expect(first.role === 'user' && first.images).toBeFalsy();
    expect(first.content).toBe('first\n\n(2 earlier photos not shown again)');
    const second = history[2];
    expect(second.content).toBe('second');
  });

  test('a photo that cannot be read is noted and the rest still go', async () => {
    const history = await toChatHistory([user('look', [photo('missing.jpg'), photo('ok.jpg')])]);
    const turn = history[0];
    expect(turn.role === 'user' && turn.images?.map((i) => i.base64)).toEqual(['b64:ok.jpg']);
    expect(turn.content).toBe('look\n\n(a photo could not be read)');
  });

  test('a message with only photos sends no text', async () => {
    const history = await toChatHistory([user('', [photo('x.jpg')])]);
    expect(history[0].content).toBe('');
  });
});

test('something shared waits in the box of a new chat, unsent, until another chat is opened', async () => {
  const { useChatStore } = await Promise.resolve(jest.requireActual<typeof import('@/store/chatStore')>('@/store/chatStore'));
  const image = { uri: 'a.jpg', mimeType: 'image/jpeg', width: 1, height: 1 };
  await useChatStore.getState().startDraft({} as never, { text: 'https://a.test', images: [image] });
  expect(useChatStore.getState()).toMatchObject({ conversationId: null, messages: [], streaming: null, draft: { text: 'https://a.test', images: [image] } });
  await useChatStore.getState().open({} as never, null);
  expect(useChatStore.getState().draft).toBeNull();
});
