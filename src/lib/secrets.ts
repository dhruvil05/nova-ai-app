import * as SecureStore from 'expo-secure-store';

// API keys never go into the database; they live in the Android Keystore-backed secure store.
const keyFor = (providerId: number) => `nova.provider.${providerId}.apiKey`;

export async function getApiKey(providerId: number): Promise<string> {
  return (await SecureStore.getItemAsync(keyFor(providerId))) ?? '';
}

export async function setApiKey(providerId: number, apiKey: string) {
  if (apiKey) {
    await SecureStore.setItemAsync(keyFor(providerId), apiKey);
  } else {
    await SecureStore.deleteItemAsync(keyFor(providerId));
  }
}

export async function deleteApiKey(providerId: number) {
  await SecureStore.deleteItemAsync(keyFor(providerId));
}

// The Picovoice AccessKey for the wake word (spec §9.2), kept like the AI keys.
const PICOVOICE_KEY = 'nova.picovoice.accessKey';

export async function getPicovoiceKey(): Promise<string> {
  return (await SecureStore.getItemAsync(PICOVOICE_KEY)) ?? '';
}

export async function setPicovoiceKey(accessKey: string) {
  if (accessKey) await SecureStore.setItemAsync(PICOVOICE_KEY, accessKey);
  else await SecureStore.deleteItemAsync(PICOVOICE_KEY);
}

// The web search key, and the password automatic backups are locked with.
const SEARCH_KEY = 'nova.search.apiKey';
const BACKUP_PASSWORD = 'nova.backup.password';

export async function getSearchKey(): Promise<string> {
  return (await SecureStore.getItemAsync(SEARCH_KEY)) ?? '';
}

export async function setSearchKey(apiKey: string) {
  if (apiKey) await SecureStore.setItemAsync(SEARCH_KEY, apiKey);
  else await SecureStore.deleteItemAsync(SEARCH_KEY);
}

export async function getBackupPassword(): Promise<string> {
  return (await SecureStore.getItemAsync(BACKUP_PASSWORD)) ?? '';
}

export async function setBackupPassword(password: string) {
  if (password) await SecureStore.setItemAsync(BACKUP_PASSWORD, password);
  else await SecureStore.deleteItemAsync(BACKUP_PASSWORD);
}
