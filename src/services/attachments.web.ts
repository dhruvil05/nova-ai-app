import type { ImageAttachment } from './attachments';

export type { ImageAttachment };

// The web preview has no app folder to copy photos into, so each photo is
// kept as a data URI in the message itself. Fine for trying the flow.
// The limits match attachments.ts.

export const MAX_IMAGES = 4;
const MAX_SIDE = 1568;
const JPEG_QUALITY = 0.8;

export async function pickImages(limit: number): Promise<ImageAttachment[]> {
  const ImagePicker = await import('expo-image-picker');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
  });
  if (result.canceled) return [];

  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const images: ImageAttachment[] = [];
  for (const asset of result.assets.slice(0, limit)) {
    let context = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > MAX_SIDE) {
      context = context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    }
    const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true });
    images.push({ uri: `data:image/jpeg;base64,${saved.base64}`, mimeType: 'image/jpeg', width: saved.width, height: saved.height });
  }
  return images;
}

export async function readImageBase64(image: ImageAttachment): Promise<string> {
  return image.uri.slice(image.uri.indexOf(',') + 1);
}

export async function removeUnusedImages(_usedUris: Set<string>) {}

export async function addImages(_uris: string[]): Promise<ImageAttachment[]> {
  throw new Error('Sharing to Nova works on the phone, not in the web preview.');
}
