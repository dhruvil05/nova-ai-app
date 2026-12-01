import { SymbolView, type AndroidSymbol, type SymbolViewProps } from 'expo-symbols';

// SF Symbols on iOS, Material Symbols on Android and web.
const ICONS = {
  history: { ios: 'clock.arrow.circlepath', android: 'history' },
  settings: { ios: 'gearshape', android: 'settings' },
  newChat: { ios: 'square.and.pencil', android: 'edit_square' },
  send: { ios: 'arrow.up', android: 'arrow_upward' },
  stop: { ios: 'stop.fill', android: 'stop' },
  delete: { ios: 'trash', android: 'delete' },
  add: { ios: 'plus', android: 'add' },
  check: { ios: 'checkmark', android: 'check' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more' },
  chevronUp: { ios: 'chevron.up', android: 'expand_less' },
  forward: { ios: 'arrow.right', android: 'arrow_forward' },
  show: { ios: 'eye', android: 'visibility' },
  hide: { ios: 'eye.slash', android: 'visibility_off' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
  edit: { ios: 'pencil', android: 'edit' },
  image: { ios: 'photo', android: 'image' },
  mic: { ios: 'mic', android: 'mic' },
  voice: { ios: 'waveform', android: 'graphic_eq' },
  music: { ios: 'music.note', android: 'music_note' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  pause: { ios: 'pause.fill', android: 'pause' },
  skipNext: { ios: 'forward.end.fill', android: 'skip_next' },
  skipPrevious: { ios: 'backward.end.fill', android: 'skip_previous' },
  shuffle: { ios: 'shuffle', android: 'shuffle' },
  repeat: { ios: 'repeat', android: 'repeat' },
  repeatOne: { ios: 'repeat.1', android: 'repeat_one' },
  artist: { ios: 'music.microphone', android: 'artist' },
  album: { ios: 'square.stack', android: 'album' },
  download: { ios: 'square.and.arrow.down', android: 'download' },
  folder: { ios: 'folder', android: 'folder' },
  filePdf: { ios: 'doc.richtext', android: 'picture_as_pdf' },
  fileWord: { ios: 'doc.text', android: 'description' },
  fileText: { ios: 'doc.plaintext', android: 'article' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  openExternal: { ios: 'arrow.up.right.square', android: 'open_in_new' },
  close: { ios: 'xmark', android: 'close' },
  sparkles: { ios: 'sparkles', android: 'auto_awesome' },
  search: { ios: 'magnifyingglass', android: 'search' },
  error: { ios: 'exclamationmark.triangle', android: 'warning' },
  declined: { ios: 'nosign', android: 'block' },
  thinking: { ios: 'lightbulb', android: 'lightbulb' },
  tool: { ios: 'wrench.and.screwdriver', android: 'build' },
  memory: { ios: 'brain', android: 'psychology' },
  reminder: { ios: 'bell', android: 'notifications' },
  notes: { ios: 'note.text', android: 'sticky_note_2' },
  lock: { ios: 'lock.fill', android: 'lock' },
  lockOpen: { ios: 'lock.open', android: 'lock_open' },
} satisfies Record<string, { ios: SymbolViewProps['name'] & string; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const { ios, android } = ICONS[name];
  return <SymbolView name={{ ios, android, web: android }} size={size} tintColor={color} />;
}
