import { requireOptionalNativeModule } from 'expo';

/** A photo attached to a message, stored in the app's own folder. */
export interface ImageAttachment {
  uri: string;
  mimeType: string;
  width: number;
  height: number;
}

/** Most photos in one message. */
export const MAX_IMAGES = 4;
/** Longest side after resizing: enough for vision models, small enough to send quickly (and under every provider's limit). */
const MAX_SIDE = 1568;
const JPEG_QUALITY = 0.8;
const FOLDER = 'attachments';

/** Photo picking needs native modules that only newer builds of Nova contain. */
function nativeCodeAvailable() {
  return !!requireOptionalNativeModule('ExponentImagePicker') && !!requireOptionalNativeModule('ExpoImageManipulator');
}

async function attachmentsFolder() {
  const { Directory, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  return folder;
}

/**
 * Lets the user pick up to `limit` photos, then shrinks each and copies it
 * into the app's folder, so it stays available even if the original is deleted.
 * Resolves with nothing if the user cancels.
 */
export async function pickImages(limit: number): Promise<ImageAttachment[]> {
  if (!nativeCodeAvailable()) {
    throw new Error('Attaching photos needs a newer build of Nova than the one installed on this phone.');
  }
  const ImagePicker = await import('expo-image-picker');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
  });
  if (result.canceled) return [];
  return addImages(result.assets.slice(0, limit).map((asset) => asset.uri));
}

/** Shrinks photos and copies them into the app's folder, ready to attach to a message. */
export async function addImages(uris: string[]): Promise<ImageAttachment[]> {
  if (!nativeCodeAvailable()) {
    throw new Error('Attaching photos needs a newer build of Nova than the one installed on this phone.');
  }
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const { File } = await import('expo-file-system');
  const folder = await attachmentsFolder();
  const images: ImageAttachment[] = [];
  for (const [i, uri] of uris.entries()) {
    let rendered = await ImageManipulator.manipulate(uri).renderAsync();
    if (Math.max(rendered.width, rendered.height) > MAX_SIDE) {
      const size = rendered.width >= rendered.height ? { width: MAX_SIDE } : { height: MAX_SIDE };
      rendered = await ImageManipulator.manipulate(rendered).resize(size).renderAsync();
    }
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
    const file = new File(folder, `${Date.now()}-${i}.jpg`);
    new File(saved.uri).moveSync(file);
    images.push({ uri: file.uri, mimeType: 'image/jpeg', width: saved.width, height: saved.height });
  }
  return images;
}

/** The photo's bytes as base64, for sending to a vision model. */
export async function readImageBase64(image: ImageAttachment): Promise<string> {
  const { File } = await import('expo-file-system');
  return new File(image.uri).base64();
}

/**
 * Deletes stored photos that no message refers to any more, such as those
 * from deleted chats. Run once at startup; failures are ignored.
 */
export async function removeUnusedImages(usedUris: Set<string>) {
  if (!nativeCodeAvailable()) return;
  try {
    const { File } = await import('expo-file-system');
    for (const entry of (await attachmentsFolder()).list()) {
      if (entry instanceof File && !usedUris.has(entry.uri)) entry.delete();
    }
  } catch {
    // Unused files only waste space; try again next start.
  }
}
