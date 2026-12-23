// expo-secure-store has no web implementation. Web is only a development
// preview, so keys fall back to localStorage there. Never ship this to users.
const keyFor = (providerId: number) => `nova.provider.${providerId}.apiKey`;

export async function getApiKey(providerId: number): Promise<string> {
  return localStorage.getItem(keyFor(providerId)) ?? '';
}

export async function setApiKey(providerId: number, apiKey: string) {
  if (apiKey) {
    localStorage.setItem(keyFor(providerId), apiKey);
  } else {
    localStorage.removeItem(keyFor(providerId));
  }
}

export async function deleteApiKey(providerId: number) {
  localStorage.removeItem(keyFor(providerId));
}

const PICOVOICE_KEY = 'nova.picovoice.accessKey';

export async function getPicovoiceKey(): Promise<string> {
  return localStorage.getItem(PICOVOICE_KEY) ?? '';
}

export async function setPicovoiceKey(accessKey: string) {
  if (accessKey) localStorage.setItem(PICOVOICE_KEY, accessKey);
  else localStorage.removeItem(PICOVOICE_KEY);
}

const SEARCH_KEY = 'nova.search.apiKey';

export async function getSearchKey(): Promise<string> {
  return localStorage.getItem(SEARCH_KEY) ?? '';
}

export async function setSearchKey(apiKey: string) {
  if (apiKey) localStorage.setItem(SEARCH_KEY, apiKey);
  else localStorage.removeItem(SEARCH_KEY);
}

// Backups don't run in the web preview, so there is no password to keep.
export async function getBackupPassword(): Promise<string> {
  return '';
}

export async function setBackupPassword(_password: string) {}
