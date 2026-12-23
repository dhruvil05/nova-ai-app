import * as Sharing from 'expo-sharing';

// What another app shared to Nova through Android's share sheet.

export interface SharedFile {
  uri: string;
  name: string;
  mimeType: string | null;
}

export interface IncomingShare {
  /** Shared text or link; empty when files were shared. */
  text: string;
  files: SharedFile[];
}

/** The share waiting to be handled, or null if there is none Nova can read. */
export async function readIncomingShare(): Promise<IncomingShare | null> {
  const payloads = Sharing.getSharedPayloads();
  const text = payloads
    .filter((p) => p.shareType === 'text' || p.shareType === 'url')
    .map((p) => p.value?.trim())
    .filter(Boolean)
    .join('\n');
  if (text) return { text, files: [] };
  if (!payloads.length) return null;
  // Only files are resolved: resolving a link would open the web page.
  const resolved = await Sharing.getResolvedSharedPayloadsAsync();
  const files = resolved.flatMap((p) =>
    p.contentUri
      ? [{ uri: p.contentUri.replace(/^file:\/+/, 'file:///'), name: p.originalName || 'Shared file', mimeType: p.contentMimeType ?? null }]
      : []
  );
  return files.length ? { text: '', files } : null;
}

/** Forgets the share, so opening Nova again doesn't show it. */
export async function clearIncomingShare() {
  Sharing.clearSharedPayloads();
}
