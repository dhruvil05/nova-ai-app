import { AppState } from 'react-native';

import { chatOnDevice, warmUpDevice, type DeviceModel } from './providers/device';
import { LlmError, type ChatRequest, type ChatResult } from './types';

// Keeps one model loaded at a time. Loading takes seconds and uses a lot of
// memory, so the model stays loaded between messages and is freed after a
// few idle minutes or when Nova goes to the background.

const IDLE_MS = 5 * 60_000;
/** Room for the system prompt, tool list and recent messages. */
const CONTEXT_TOKENS = 8192;

let loaded: { path: string; context: import('llama.rn').LlamaContext } | null = null;
let loading: Promise<import('llama.rn').LlamaContext> | null = null;
let busy = 0;
/** The warm-up in progress, which a chat waits for: it reads the same start of the prompt. */
let warming: Promise<void> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

AppState.addEventListener('change', (state) => {
  if (state === 'background' && !busy) void unloadDeviceModel();
});

export async function chatWithDeviceModel(path: string, request: ChatRequest): Promise<ChatResult> {
  return withModel(path, async (model) => {
    await warming?.catch(() => {});
    return chatOnDevice(model, request);
  });
}

/** Loads the model and reads the system prompt and tools before the user sends anything. Errors are ignored: the chat reports them. */
export function warmUpDeviceModel(path: string, system: string, tools: ChatRequest['tools']) {
  if (warming) return;
  warming = withModel(path, (model) => warmUpDevice(model, system, tools))
    .catch(() => {})
    .finally(() => {
      warming = null;
    });
}

async function withModel<T>(path: string, run: (model: DeviceModel) => Promise<T>): Promise<T> {
  busy++;
  clearTimeout(idleTimer);
  try {
    return await run((await load(path)) as unknown as DeviceModel);
  } finally {
    busy--;
    if (!busy) idleTimer = setTimeout(() => void unloadDeviceModel(), IDLE_MS);
  }
}

async function load(path: string) {
  if (loaded?.path === path) return loaded.context;
  if (loading) await loading.catch(() => {});
  if (loaded?.path === path) return loaded.context;
  await unloadDeviceModel();

  const { File } = await import('expo-file-system');
  if (!new File(path).exists) throw new LlmError('The model file is missing. Import it again in the provider’s model list.');

  const { initLlama } = await import('llama.rn');
  // shortcut: CPU only; try n_gpu_layers on Adreno phones (OpenCL) in the speed step.
  loading = initLlama({ model: path, n_ctx: CONTEXT_TOKENS, n_gpu_layers: 0, use_mlock: false });
  try {
    const context = await loading;
    loaded = { path, context };
    return context;
  } catch (error) {
    throw new LlmError(`Could not load the model: ${error instanceof Error ? error.message : String(error)}. The phone may not have enough free memory.`);
  } finally {
    loading = null;
  }
}

export async function unloadDeviceModel() {
  const current = loaded;
  loaded = null;
  await current?.context.release().catch(() => {});
}
