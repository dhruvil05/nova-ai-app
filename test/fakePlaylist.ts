/**
 * A stand-in for expo-audio's playlist in tests. Like the real ones, it
 * reports its status after every change, including the half-built states
 * while a queue is rebuilt, and it adjusts its position when songs are
 * inserted or removed before the current one.
 */
type Status = { currentIndex: number; trackCount: number; playing: boolean; currentTime: number; duration: number };

export class FakePlaylist {
  sources: { uri: string }[] = [];
  currentIndex = 0;
  playing = false;
  loop = 'none';
  /** Every song the lock screen was told about, in order. */
  lockScreen: string[] = [];
  /** Changes that would interrupt the song playing now. */
  interruptions = 0;
  private listener: ((status: Status) => void) | null = null;

  addListener(_event: string, listener: (status: Status) => void) {
    this.listener = listener;
  }
  emit() {
    this.listener?.({ currentIndex: this.currentIndex, trackCount: this.sources.length, playing: this.playing, currentTime: 0, duration: 0 });
  }
  add(source: { uri: string }) {
    this.sources.push(source);
    this.emit();
  }
  insert(source: { uri: string }, index: number) {
    this.sources.splice(index, 0, source);
    if (index <= this.currentIndex && this.sources.length > 1) this.currentIndex++;
    this.emit();
  }
  remove(index: number) {
    if (index === this.currentIndex) this.interruptions++;
    this.sources.splice(index, 1);
    if (index < this.currentIndex) this.currentIndex--;
    this.emit();
  }
  clear() {
    this.sources = [];
    this.currentIndex = 0;
    this.emit();
  }
  skipTo(index: number) {
    this.currentIndex = index;
    this.emit();
  }
  next() {
    if (this.currentIndex + 1 < this.sources.length) this.skipTo(this.currentIndex + 1);
  }
  previous() {
    if (this.currentIndex > 0) this.skipTo(this.currentIndex - 1);
  }
  play() {
    this.playing = true;
    this.emit();
  }
  pause() {
    this.playing = false;
    this.emit();
  }
  async seekTo() {}
  setActiveForLockScreen(active: boolean, metadata?: { title?: string }) {
    if (active && metadata?.title) this.lockScreen.push(metadata.title);
  }
  updateLockScreenMetadata(metadata: { title?: string }) {
    if (metadata.title) this.lockScreen.push(metadata.title);
  }
}
