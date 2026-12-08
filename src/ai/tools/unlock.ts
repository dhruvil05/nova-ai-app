import type { Tool } from './tool';

export const UNLOCK_TOOL = 'ask_to_unlock';

/**
 * Only offered while the phone is locked. The model calls it when a request
 * needs the user's private things; if the owner unlocks, the request is
 * answered again from the start with every tool.
 */
export const unlockTool: Tool = {
  name: UNLOCK_TOOL,
  description:
    "The phone is locked, so the user's notes, files, past chats, memories and reminders are hidden from you, and you can't change or delete anything. When a request needs any of them, call this: it asks the user to unlock the phone with fingerprint, face or PIN. If they do, the request is answered again with full access.",
  inputSchema: { type: 'object', properties: {} },
  icon: 'lock',
  label: (_input, result) => (!result ? 'Asking to unlock the phone' : result.unlocked ? 'Phone unlocked' : 'Phone stayed locked'),
  lockedOk: true,
  run: async (_input, { unlock }) => {
    if (!unlock) return { unlocked: true, message: 'The phone is already unlocked.' };
    return (await unlock())
      ? { unlocked: true }
      : { unlocked: false, message: "The user didn't unlock the phone, so their private things stay hidden. Say so in one short sentence." };
  },
};
