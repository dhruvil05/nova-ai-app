import { create } from 'zustand';

import { unloadDeviceModel } from '@/ai/deviceEngine';
import {
  createModelDownload,
  deleteDeviceModel,
  discardDownload,
  finishDownload,
  listDeviceModels,
  RECOMMENDED,
  type DeviceModelFile,
  type DownloadTask,
} from '@/services/deviceModels';

// Model files on the phone and downloads in progress. Downloads keep going
// while you use the rest of the app.
// shortcut: a download stops if Android closes Nova and starts over next time; persist task.savable() if that's common.

export interface DownloadState {
  fraction: number;
  status: 'active' | 'paused' | 'error';
  error?: string;
}

interface PhoneModelsState {
  files: DeviceModelFile[];
  downloads: Record<string, DownloadState>;
  refresh: () => Promise<void>;
  download: (file: string) => Promise<void>;
  pause: (file: string) => Promise<void>;
  resume: (file: string) => Promise<void>;
  cancel: (file: string) => Promise<void>;
  remove: (file: string) => Promise<void>;
}

const tasks = new Map<string, DownloadTask>();
const modelFor = (file: string) => RECOMMENDED.find((m) => m.file === file)!;

export const usePhoneModelsStore = create<PhoneModelsState>((set, get) => {
  const update = (file: string, next: DownloadState | null) =>
    set((s) => {
      const downloads = { ...s.downloads };
      if (next) downloads[file] = next;
      else delete downloads[file];
      return { downloads };
    });

  /** Waits for a started or resumed task: null means it was paused or cancelled. */
  const follow = async (file: string, run: Promise<unknown>) => {
    try {
      const done = await run;
      if (!done) return;
      tasks.delete(file);
      await finishDownload(modelFor(file));
      update(file, null);
      await get().refresh();
    } catch (error) {
      tasks.delete(file);
      if (!get().downloads[file]) return; // cancelled
      await discardDownload(modelFor(file));
      const message = error instanceof Error ? error.message : String(error);
      update(file, { fraction: 0, status: 'error', error: `Download failed: ${message}` });
    }
  };

  return {
    files: [],
    downloads: {},

    refresh: async () => set({ files: await listDeviceModels() }),

    download: async (file) => {
      if (tasks.has(file)) return;
      update(file, { fraction: 0, status: 'active' });
      try {
        const task = await createModelDownload(modelFor(file), (fraction) => {
          if (get().downloads[file]?.status === 'active') update(file, { fraction, status: 'active' });
        });
        tasks.set(file, task);
        void follow(file, task.downloadAsync());
      } catch (error) {
        update(file, { fraction: 0, status: 'error', error: error instanceof Error ? error.message : String(error) });
      }
    },

    pause: async (file) => {
      const task = tasks.get(file);
      const current = get().downloads[file];
      if (!task || !current) return;
      update(file, { ...current, status: 'paused' });
      await task.pauseAsync();
    },

    resume: async (file) => {
      const task = tasks.get(file);
      const current = get().downloads[file];
      if (!task || !current) return;
      update(file, { ...current, status: 'active' });
      void follow(file, task.resumeAsync());
    },

    cancel: async (file) => {
      const task = tasks.get(file);
      tasks.delete(file);
      update(file, null);
      task?.cancel();
      await discardDownload(modelFor(file));
    },

    remove: async (file) => {
      // The model may be loaded for chat; free it before deleting its file.
      await unloadDeviceModel();
      await deleteDeviceModel(file);
      await get().refresh();
    },
  };
});
