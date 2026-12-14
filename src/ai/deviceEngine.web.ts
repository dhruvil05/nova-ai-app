import { LlmError, type ChatRequest, type ChatResult } from './types';

// llama.rn has no web build: models on the phone run only in the Android app.

export async function chatWithDeviceModel(_path: string, _request: ChatRequest): Promise<ChatResult> {
  throw new LlmError('Models on this phone run only in the Android app, not in the web preview.');
}

export function warmUpDeviceModel(_path: string, _system: string, _tools: ChatRequest['tools']) {}

export async function unloadDeviceModel() {}
