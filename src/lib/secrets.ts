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
