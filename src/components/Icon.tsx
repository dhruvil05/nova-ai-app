import { SymbolView, type AndroidSymbol, type SymbolViewProps } from 'expo-symbols';
import iconFont from 'expo-symbols/androidWeights/regular';
import { StyleSheet, Text, View } from 'react-native';

/** The icon font, loaded with the app's own font in app/_layout.tsx. */
export const ICON_FONT = { fontFamily: iconFont.name, fontDefinitions: [{ path: iconFont.font }] };

// SF Symbols on iOS, Material Symbols on Android and web. `code` is the Material
// Symbol's character in the icon font; test/icons.test.ts checks it matches the name.
export const ICONS = {
  history: { ios: 'clock.arrow.circlepath', android: 'history', code: 0xe889 },
  settings: { ios: 'gearshape', android: 'settings', code: 0xe8b8 },
  newChat: { ios: 'square.and.pencil', android: 'edit_square', code: 0xf88d },
  send: { ios: 'arrow.up', android: 'arrow_upward', code: 0xe5d8 },
  stop: { ios: 'stop.fill', android: 'stop', code: 0xe047 },
  delete: { ios: 'trash', android: 'delete', code: 0xe872 },
  add: { ios: 'plus', android: 'add', code: 0xe145 },
  check: { ios: 'checkmark', android: 'check', code: 0xe5ca },
  back: { ios: 'chevron.left', android: 'arrow_back', code: 0xe5c4 },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', code: 0xe5cc },
  chevronDown: { ios: 'chevron.down', android: 'expand_more', code: 0xe5cf },
  chevronUp: { ios: 'chevron.up', android: 'expand_less', code: 0xe5ce },
  forward: { ios: 'arrow.right', android: 'arrow_forward', code: 0xe5c8 },
  show: { ios: 'eye', android: 'visibility', code: 0xe8f4 },
  hide: { ios: 'eye.slash', android: 'visibility_off', code: 0xe8f5 },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', code: 0xe5d5 },
  copy: { ios: 'doc.on.doc', android: 'content_copy', code: 0xe14d },
  edit: { ios: 'pencil', android: 'edit', code: 0xe3c9 },
  image: { ios: 'photo', android: 'image', code: 0xe3f4 },
  mic: { ios: 'mic', android: 'mic', code: 0xe029 },
  voice: { ios: 'waveform', android: 'graphic_eq', code: 0xe1b8 },
  music: { ios: 'music.note', android: 'music_note', code: 0xe405 },
  play: { ios: 'play.fill', android: 'play_arrow', code: 0xe037 },
  pause: { ios: 'pause.fill', android: 'pause', code: 0xe034 },
  skipNext: { ios: 'forward.end.fill', android: 'skip_next', code: 0xe044 },
  skipPrevious: { ios: 'backward.end.fill', android: 'skip_previous', code: 0xe045 },
  shuffle: { ios: 'shuffle', android: 'shuffle', code: 0xe043 },
  repeat: { ios: 'repeat', android: 'repeat', code: 0xe040 },
  repeatOne: { ios: 'repeat.1', android: 'repeat_one', code: 0xe041 },
  artist: { ios: 'music.microphone', android: 'artist', code: 0xe01a },
  album: { ios: 'square.stack', android: 'album', code: 0xe019 },
  download: { ios: 'square.and.arrow.down', android: 'download', code: 0xf090 },
  folder: { ios: 'folder', android: 'folder', code: 0xe2c7 },
  filePdf: { ios: 'doc.richtext', android: 'picture_as_pdf', code: 0xe415 },
  fileWord: { ios: 'doc.text', android: 'description', code: 0xe873 },
  fileText: { ios: 'doc.plaintext', android: 'article', code: 0xef42 },
  share: { ios: 'square.and.arrow.up', android: 'share', code: 0xe80d },
  openExternal: { ios: 'arrow.up.right.square', android: 'open_in_new', code: 0xe89e },
  close: { ios: 'xmark', android: 'close', code: 0xe5cd },
  sparkles: { ios: 'sparkles', android: 'auto_awesome', code: 0xe65f },
  search: { ios: 'magnifyingglass', android: 'search', code: 0xe8b6 },
  error: { ios: 'exclamationmark.triangle', android: 'warning', code: 0xe002 },
  declined: { ios: 'nosign', android: 'block', code: 0xe14b },
  thinking: { ios: 'lightbulb', android: 'lightbulb', code: 0xe0f0 },
  tool: { ios: 'wrench.and.screwdriver', android: 'build', code: 0xe869 },
  memory: { ios: 'brain', android: 'psychology', code: 0xea4a },
  reminder: { ios: 'bell', android: 'notifications', code: 0xe7f4 },
  notes: { ios: 'note.text', android: 'sticky_note_2', code: 0xf1fc },
  person: { ios: 'person', android: 'person', code: 0xe7fd },
  web: { ios: 'globe', android: 'language', code: 0xe894 },
  shield: { ios: 'checkmark.shield', android: 'verified_user', code: 0xe8e8 },
  backup: { ios: 'externaldrive', android: 'save', code: 0xe161 },
  key: { ios: 'key', android: 'key', code: 0xe73c },
  battery: { ios: 'battery.100', android: 'battery_full', code: 0xe1a4 },
  phone: { ios: 'iphone', android: 'smartphone', code: 0xe32c },
  lock: { ios: 'lock.fill', android: 'lock', code: 0xe897 },
  lockOpen: { ios: 'lock.open', android: 'lock_open', code: 0xe898 },
} satisfies Record<string, { ios: SymbolViewProps['name'] & string; android: AndroidSymbol; code: number }>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const { ios, code } = ICONS[name];
  if (process.env.EXPO_OS === 'ios') return <SymbolView name={ios} size={size} tintColor={color} />;
  // Not SymbolView: there the icon grows with the phone's text size but its box
  // doesn't, which pushes the icon out of the middle of its circle.
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <Text allowFontScaling={false} aria-hidden style={[styles.glyph, { fontSize: size, lineHeight: size, color }]}>
        {String.fromCharCode(code)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  glyph: { fontFamily: ICON_FONT.fontFamily, textAlign: 'center', includeFontPadding: false },
});
