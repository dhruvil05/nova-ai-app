import { create } from 'zustand';

interface FilesState {
  /** Goes up whenever a file is added, read, renamed or deleted, so screens showing files know to reload. */
  version: number;
  changed: () => void;
}

export const useFilesStore = create<FilesState>((set) => ({
  version: 0,
  changed: () => set((s) => ({ version: s.version + 1 })),
}));
