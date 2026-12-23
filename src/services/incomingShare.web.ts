// Other apps can't share to the web preview.
import type { IncomingShare } from './incomingShare';

export type { IncomingShare, SharedFile } from './incomingShare';

export async function readIncomingShare(): Promise<IncomingShare | null> {
  return null;
}

export async function clearIncomingShare() {}
