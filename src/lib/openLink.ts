import { Alert, Linking } from 'react-native';

import { confirm } from '@/lib/confirm';

/**
 * Where a link from an AI reply would go, or null if Nova won't open it.
 * Only web, email and phone links: others (intent:, file:, content:, app
 * schemes) could reach into other apps or the phone's files.
 */
export function linkTarget(url: string): string | null {
  const web = url.match(/^https?:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i);
  if (web) return web[1].toLowerCase();
  const other = url.match(/^(mailto|tel):([^?]*)/i);
  return other && other[2] ? decodeURIComponentSafe(other[2]) : null;
}

function decodeURIComponentSafe(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Opens a link from an AI reply only after the user sees the full address,
 * since a reply (or something it read) can hide private data in a link.
 */
export async function openLink(url: string) {
  const target = linkTarget(url);
  if (!target) {
    Alert.alert('Link not opened', `Nova only opens web, email and phone links.\n\n${url.slice(0, 300)}`);
    return;
  }
  const shown = url.length > 300 ? `${url.slice(0, 300)}…` : url;
  if (await confirm(`Open ${target}?`, `Check the full address before opening; anything in it is sent there.\n\n${shown}`, 'Open')) {
    await Linking.openURL(url).catch(() => {});
  }
}
