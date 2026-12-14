import { Platform } from 'react-native';

import type { ModelInfo } from '@/ai/types';

// Model files (.gguf) for the "On this phone" provider live in
// <documents>/models. A provider's model is the file name.

const FOLDER = 'models';
/** Downloads go to "<name>.part" and are renamed once complete, so a half file is never offered as a model. */
const PART = '.part';
const GB = 1e9;

export interface RecommendedModel {
  /** The file name, which is also the model id. */
  file: string;
  title: string;
  description: string;
  url: string;
  bytes: number;
  /** Below this much RAM the model may not load or may make other apps close. */
  minRamGb: number;
}

// Sizes from Hugging Face (unsloth's GGUF builds), checked 2026-12-14.
export const RECOMMENDED: RecommendedModel[] = [
  {
    file: 'Qwen3-1.7B-Q4_K_M.gguf',
    title: 'Qwen3 1.7B',
    description: 'Quick, and good at using Nova’s tools. Suits most phones.',
    url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q4_K_M.gguf',
    bytes: 1_107_409_472,
    minRamGb: 6,
  },
  {
    file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    title: 'Qwen3 4B',
    description: 'Smarter answers, about half as fast. For phones with 8 GB of RAM or more.',
    url: 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    bytes: 2_497_281_120,
    minRamGb: 8,
  },
];

export const formatSize = (bytes: number) => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/**
 * Whether a download fits: an error stops it (not enough space), a warning
 * is shown but the user may go ahead (little RAM). Room is kept for the
 * phone itself: 500 MB of space.
 */
export function checkDownload(model: Pick<RecommendedModel, 'bytes' | 'minRamGb'>, freeBytes: number, totalRamBytes: number | null) {
  if (freeBytes - model.bytes < 500e6) {
    return { error: `Not enough free space: this model needs ${formatSize(model.bytes)} and the phone has ${formatSize(Math.max(0, freeBytes))} free.` };
  }
  // Phones report a little less than the RAM on the box (8 GB shows as about 7.5).
  if (totalRamBytes !== null && totalRamBytes < model.minRamGb * GB * 0.9) {
    return {
      warning: `This phone has ${Math.round(totalRamBytes / GB)} GB of RAM; this model is meant for ${model.minRamGb} GB or more. It may be slow or fail to load.`,
    };
  }
  return {};
}

async function modelsFolder() {
  const { Directory, Paths } = await import('expo-file-system');
  const folder = new Directory(Paths.document, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true });
  return folder;
}

export async function deviceModelPath(name: string) {
  const { File } = await import('expo-file-system');
  return new File(await modelsFolder(), name).uri;
}

export interface DeviceModelFile extends ModelInfo {
  bytes: number;
}

export async function listDeviceModels(): Promise<DeviceModelFile[]> {
  if (Platform.OS === 'web') return [];
  const { File } = await import('expo-file-system');
  return (await modelsFolder())
    .list()
    .filter((item): item is InstanceType<typeof File> => item instanceof File && item.name.toLowerCase().endsWith('.gguf'))
    .map((file) => {
      const known = RECOMMENDED.find((m) => m.file === file.name);
      return { id: file.name, name: `${known?.title ?? file.name.replace(/\.gguf$/i, '')} · ${formatSize(file.size)}`, bytes: file.size };
    });
}

export async function deleteDeviceModel(name: string) {
  const { File } = await import('expo-file-system');
  const file = new File(await modelsFolder(), name);
  if (file.exists) file.delete();
}

/** Lets the user pick a .gguf file and moves it into Nova's models folder. Resolves with its name, or null if cancelled. */
export async function importDeviceModel(): Promise<string | null> {
  if (Platform.OS === 'web') throw new Error('Models on this phone can only be added in the Android app.');
  const DocumentPicker = await import('expo-document-picker');
  // Android has no MIME type for .gguf, so any file is allowed and the name is checked.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const { File } = await import('expo-file-system');
  const picked = new File(asset.uri);
  if (!asset.name.toLowerCase().endsWith('.gguf')) {
    picked.delete();
    throw new Error('Choose a model file ending in .gguf, for example Qwen3-1.7B-Q4_K_M.gguf.');
  }
  const name = asset.name.replace(/[^\w.\-]+/g, '_');
  // Moving from the picker's cache copy avoids keeping a second multi-gigabyte copy.
  await picked.move(new File(await modelsFolder(), name), { overwrite: true });
  return name;
}

export type DownloadTask = import('expo-file-system').DownloadTask;

/** Free space, total RAM (null if unknown) and whether a download of this model may start. */
export async function downloadCheck(model: RecommendedModel) {
  const { Paths } = await import('expo-file-system');
  const Device = await import('expo-device');
  return checkDownload(model, Paths.availableDiskSpace, Device.totalMemory);
}

/**
 * Starts downloading a recommended model into "<file>.part". The caller
 * keeps the task to pause, resume or cancel it, and calls finishDownload
 * once downloadAsync resolves with a file.
 */
export async function createModelDownload(model: RecommendedModel, onProgress: (fraction: number) => void): Promise<DownloadTask> {
  const { File } = await import('expo-file-system');
  const part = new File(await modelsFolder(), model.file + PART);
  if (part.exists) part.delete();
  return File.createDownloadTask(model.url, part, {
    onProgress: ({ bytesWritten, totalBytes }) => onProgress(bytesWritten / (totalBytes > 0 ? totalBytes : model.bytes)),
  });
}

/** Checks the downloaded size and gives the file its real name. */
export async function finishDownload(model: RecommendedModel) {
  const { File } = await import('expo-file-system');
  const folder = await modelsFolder();
  const part = new File(folder, model.file + PART);
  if (part.size !== model.bytes) {
    part.delete();
    throw new Error('The download was incomplete. Try again.');
  }
  await part.move(new File(folder, model.file), { overwrite: true });
}

/** Removes a cancelled or failed download's partial file. */
export async function discardDownload(model: RecommendedModel) {
  const { File } = await import('expo-file-system');
  const part = new File(await modelsFolder(), model.file + PART);
  if (part.exists) part.delete();
}
