/**
 * Something shared to Nova arrives as newnova://expo-sharing (expo-sharing's
 * share intent); it opens the share screen. Other links are left alone. Each
 * share gets its own number, so a second one isn't mistaken for the first.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^[\w.+-]+:\/\/expo-sharing\b/.test(path) ? `/share?at=${Date.now()}` : path;
}
