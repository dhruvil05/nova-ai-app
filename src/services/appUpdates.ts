import { requireOptionalNativeModule } from 'expo';

// Over-the-air updates (expo-updates): Nova downloads a waiting update when
// it opens and uses it from the next start. This is for checking right away.

async function updates() {
  if (process.env.EXPO_OS === 'web' || !requireOptionalNativeModule('ExpoUpdates')) return null;
  const Updates = await import('expo-updates');
  // Off in development builds, which load from the dev server.
  return Updates.isEnabled && !__DEV__ ? Updates : null;
}

/** Downloads a newer update if there is one. Resolves true when it's ready to restart into. */
export async function getUpdate(): Promise<boolean> {
  const Updates = await updates();
  if (!Updates) throw new Error('Updates work in the released app, not in this build.');
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) return false;
  return (await Updates.fetchUpdateAsync()).isNew;
}

/** Restarts Nova into the downloaded update. */
export async function restartIntoUpdate() {
  await (await updates())?.reloadAsync();
}
