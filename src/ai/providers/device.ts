import { LlmError, MAX_REPLY_TOKENS, parseToolInput, type ChatRequest, type ChatResult, type StreamDelta } from '../types';
import { toWire } from './openai';

// Runs a chat on a model file on the phone through llama.rn. The engine
// (src/ai/deviceEngine.ts) loads the model; this file only turns Nova's
// request into llama.rn's OpenAI-style messages and its result back.

/** The parts of a llama.rn context this adapter uses, so tests can pass a fake. */
export interface DeviceModel {
  completion(
    params: Record<string, unknown>,
    onToken: (data: { token: string; content?: string; reasoning_content?: string }) => void
  ): Promise<{
    content: string;
    text: string;
    reasoning_content: string;
    tool_calls: { id?: string; function: { name: string; arguments: string } }[];
    stopped_limit: number;
    context_full: boolean;
    interrupted: boolean;
  }>;
  stopCompletion(): Promise<void>;
}

export const NO_PHOTOS = 'Models on this phone can’t see photos yet. Choose an online model to ask about photos.';

/** Chat on a loaded model. Photos in older messages are left out; a photo in the newest one is an error. */
export async function chatOnDevice(model: DeviceModel, request: ChatRequest): Promise<ChatResult> {
  const { system, messages, tools, maxTokens = MAX_REPLY_TOKENS, onDelta, signal } = request;
  const last = messages.findLast((m) => m.role === 'user');
  if (last?.role === 'user' && last.images?.length) throw new LlmError(NO_PHOTOS);
  if (signal?.aborted) throw abortError();

  const textOnly = messages.map((m) => (m.role === 'user' && m.images ? { ...m, images: undefined } : m));
  const withTools = !!tools?.length;

  // llama.rn reports the reply parsed so far; only the new part is passed on.
  let text = '';
  let reasoning = '';
  const emit = (type: StreamDelta['type'], sofar: string, previous: string) => {
    if (sofar.length > previous.length && sofar.startsWith(previous)) onDelta({ type, text: sofar.slice(previous.length) });
  };

  const stop = () => void model.stopCompletion();
  signal?.addEventListener('abort', stop);
  try {
    const result = await model.completion(
      { ...completionParams(system, tools, toWire(textOnly, withTools)), n_predict: maxTokens },
      (data) => {
        if (data.reasoning_content !== undefined) {
          emit('reasoning', data.reasoning_content, reasoning);
          reasoning = data.reasoning_content.startsWith(reasoning) ? data.reasoning_content : reasoning;
        }
        if (data.content !== undefined) {
          emit('text', data.content, text);
          text = data.content.startsWith(text) ? data.content : text;
        } else if (data.reasoning_content === undefined && data.token) {
          text += data.token;
          onDelta({ type: 'text', text: data.token });
        }
      }
    );
    if (signal?.aborted || result.interrupted) throw abortError();

    const toolCalls = (result.tool_calls ?? []).map((call, i) => ({
      id: call.id || `call_${Date.now()}_${i}`,
      name: call.function.name,
      input: parseToolInput(call.function.arguments),
    }));
    return {
      text: result.content ?? text,
      reasoning: result.reasoning_content ?? reasoning,
      toolCalls,
      stopReason: toolCalls.length ? 'tool_use' : result.stopped_limit || result.context_full ? 'length' : 'end',
    };
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * The request as llama.rn takes it. Warm-up and chat must build it the same
 * way: llama.cpp reuses its work only for the unchanged start of a prompt.
 */
function completionParams(system: string, tools: ChatRequest['tools'], messages: Record<string, unknown>[]) {
  return {
    messages: [{ role: 'system', content: system }, ...messages],
    ...(tools?.length && {
      tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })),
      tool_choice: 'auto',
    }),
    jinja: true,
    reasoning_format: 'auto',
    // shortcut: thinking off, as it multiplies the wait on a phone; make it a setting if users ask.
    enable_thinking: false,
  };
}

/**
 * Reads the system prompt and tools ahead of the first message, so the
 * reply starts sooner. Generates a single token, which is thrown away.
 */
export async function warmUpDevice(model: DeviceModel, system: string, tools: ChatRequest['tools']) {
  // Some chat templates (Qwen3) refuse a conversation without a user message; a real chat matches up to its start.
  await model.completion({ ...completionParams(system, tools, [{ role: 'user', content: 'Hi' }]), n_predict: 1 }, () => {});
}

function abortError() {
  const error = new Error('Stopped');
  error.name = 'AbortError';
  return error;
}
