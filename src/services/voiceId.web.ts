// Voice ID runs on the phone only; the web preview never records requests.

export function discardRecording(_uri: string | undefined) {}

export async function scoreRecording(_uri: string): Promise<number | null> {
  throw new Error('Voice ID works in the Android app.');
}
