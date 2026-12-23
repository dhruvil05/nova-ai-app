import type { Area } from '../privacy';
import type { ToolCall } from '../types';

import { chatTools } from './chats';
import { fileTools } from './files';
import { memoryTools } from './memory';
import { musicTools } from './music';
import { noteTools } from './notes';
import { reminderTools } from './reminders';
import type { ConfirmPrompt, Tool, ToolContext, ToolResult } from './tool';
import { unlockTool } from './unlock';
import { webTools } from './web';

export type { ConfirmPrompt, Tool, ToolContext, ToolResult } from './tool';

const BY_AREA: Record<Area, Tool[]> = {
  notes: noteTools,
  files: fileTools,
  music: musicTools,
  chats: chatTools,
  memories: memoryTools,
  reminders: reminderTools,
  web: webTools,
};

/** Every tool the AI can call. */
export const TOOLS: Tool[] = Object.values(BY_AREA).flat();

/** `tools` without those for the areas the user kept from the AI. */
export function withoutAreas(tools: Tool[], off: Area[]): Tool[] {
  const hidden = new Set(off.flatMap((area) => BY_AREA[area]));
  return tools.filter((tool) => !hidden.has(tool));
}

/** Private mode: nothing that reads or changes the user's things. */
export const PRIVATE_TOOLS: Tool[] = TOOLS.filter((tool) => tool.lockedOk);

/**
 * The tools offered while the phone is locked: nothing that reads the
 * user's private things or changes what's there, plus ask_to_unlock.
 */
export const LOCKED_TOOLS: Tool[] = [...TOOLS.filter((tool) => tool.lockedOk), unlockTool];

/**
 * Locked, with the owner's voice recognised: reading is fine, but a
 * recording of their voice could fool Voice ID, so anything that changes
 * or deletes the user's things needs the phone unlocked first.
 */
export function needsUnlockWhenVoiceTrusted(tool: Tool) {
  return !tool.lockedOk && !tool.readsOnly;
}

export function findTool(name: string, tools: Tool[] = TOOLS): Tool | undefined {
  return tools.find((tool) => tool.name === name);
}

/**
 * Runs one tool call. Never throws: failures, and actions the user declined,
 * come back as a result the model can read and explain.
 */
export async function executeTool(
  call: ToolCall,
  context: ToolContext,
  ask: (prompt: ConfirmPrompt) => Promise<boolean>,
  /** The tools this request was offered; a call to any other is refused. */
  tools: Tool[] = TOOLS,
  /** Tools that need the phone unlocked first (context.unlock) before they run. */
  needsUnlock?: (tool: Tool) => boolean,
  /** Ask before a tool sends the user's notes, files, chats or reminders to the AI. */
  askBeforeReading = false
): Promise<ToolResult> {
  const tool = findTool(call.name, tools);
  if (!tool) return { error: `There is no tool called "${call.name}".` };
  try {
    if (needsUnlock?.(tool) && !(await context.unlock?.())) {
      return { declined: true, message: "The phone stayed locked, so nothing was changed. Changing or deleting the user's things needs the phone unlocked." };
    }
    // Music tools are lockedOk: song names aren't private.
    if (askBeforeReading && tool.readsOnly && !tool.lockedOk) {
      const allowed = await ask({ title: 'Send to AI?', message: `Nova's AI asks to see this: ${tool.label(call.input)}. What it finds is sent to your AI provider.`, action: 'Send' });
      if (!allowed) return { declined: true, message: 'The user chose not to share this with you.' };
    }
    const prompt = await tool.confirm?.(call.input, context);
    if (prompt && !(await ask(prompt))) {
      return { declined: true, message: 'The user said no, so nothing was changed.' };
    }
    return await tool.run(call.input, context);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
