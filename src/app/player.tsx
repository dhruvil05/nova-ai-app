import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { SeekBar } from '@/components/SeekBar';
import { Text } from '@/components/Text';
import { trackSubtitle, TrackRow } from '@/components/TrackRow';
import { IconButton } from '@/components/ui';
import { next, playAt, previous, seekTo, setRepeat, setShuffle, togglePlay, usePlayer, type RepeatMode } from '@/services/player';
import { PageWidth, Radius, Spacing, Type, useColors } from '@/theme';

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: 'all', all: 'one', one: 'off' };
const REPEAT_LABEL: Record<RepeatMode, string> = { off: 'Repeat is off', all: 'Repeating the queue', one: 'Repeating this song' };

/** How many of the songs coming up are listed. */
const UP_NEXT = 100;

/** The full player: the song playing now, seek, shuffle and repeat, and what plays next. */
export default function PlayerScreen() {
  const router = useRouter();
  const colors = useColors();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const track = queue[index];
  const upcoming = queue.slice(index + 1, index + 1 + UP_NEXT);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/music'));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.topBar}>
        <IconButton icon="chevronDown" label="Close player" variant="tonal" onPress={close} />
        <Text style={[styles.topTitle, { color: colors.textSecondary }]}>Now playing</Text>
        <View style={styles.topButton} />
      </View>
      {!track ? (
        <View style={styles.nothing}>
          <Text style={[styles.nothingText, { color: colors.textSecondary }]}>Nothing is playing.</Text>
        </View>
      ) : (
        <FlatList
          data={upcoming}
          keyExtractor={(item, i) => `${item.id}-${i}`}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={[styles.art, { backgroundColor: colors.primary }]}>
                <Icon name="music" size={110} color={colors.lime} />
              </View>
              <View style={styles.titles}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                  {track.title}
                </Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                  {trackSubtitle(track)}
                </Text>
              </View>
              <SeekBar position={position} duration={duration} onSeek={seekTo} />
              <View style={styles.controls}>
                <Toggle
                  icon="shuffle"
                  label={shuffle ? 'Shuffle is on' : 'Shuffle is off'}
                  on={shuffle}
                  onPress={() => setShuffle(!shuffle)}
                />
                <Control icon="skipPrevious" label="Previous song" onPress={previous} />
                <Pressable
                  onPress={togglePlay}
                  accessibilityRole="button"
                  accessibilityLabel={playing ? 'Pause' : 'Play'}
                  style={({ pressed }) => [styles.play, { backgroundColor: colors.lime }, pressed && { opacity: 0.8 }]}>
                  <Icon name={playing ? 'pause' : 'play'} size={36} color={colors.ink} />
                </Pressable>
                <Control icon="skipNext" label="Next song" onPress={next} />
                <Toggle
                  icon={repeat === 'one' ? 'repeatOne' : 'repeat'}
                  label={REPEAT_LABEL[repeat]}
                  on={repeat !== 'off'}
                  onPress={() => setRepeat(NEXT_REPEAT[repeat])}
                />
              </View>
              {upcoming.length > 0 && <Text style={[Type.label, styles.section, { color: colors.textSecondary }]}>Up next</Text>}
            </View>
          }
          renderItem={({ item, index: i }) => <TrackRow track={item} first={i === 0} last={i === upcoming.length - 1} onPress={() => playAt(index + 1 + i)} />}
        />
      )}
    </SafeAreaView>
  );
}

function Control({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.control, pressed && { backgroundColor: colors.surfaceStrong }]}>
      <Icon name={icon} size={34} color={colors.text} />
    </Pressable>
  );
}

/** Shuffle or repeat: accent coloured with a dot underneath while on. */
function Toggle({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [styles.toggle, on && { backgroundColor: colors.accentSoft }, pressed && { backgroundColor: colors.surfaceStrong }]}>
      <Icon name={icon} size={24} color={on ? colors.accent : colors.textSecondary} />
      <View style={[styles.dot, { backgroundColor: on ? colors.accent : 'transparent' }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 15, fontWeight: '600' },
  nothing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  nothingText: { fontSize: 15 },
  list: { ...PageWidth, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl },
  header: { gap: Spacing.lg, paddingBottom: 10 },
  art: { alignSelf: 'center', width: '74%', maxWidth: 320, aspectRatio: 1, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.md },
  titles: { gap: Spacing.xs },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  subtitle: { fontSize: 16 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  play: { width: 76, height: 76, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  control: { width: 56, height: 56, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  toggle: { width: 48, height: 48, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  // Out of the layout, so the icon stays in the middle of the circle.
  dot: { position: 'absolute', bottom: 5, width: 4, height: 4, borderRadius: 2 },
  section: { marginTop: Spacing.sm, marginLeft: Spacing.xs },
});
