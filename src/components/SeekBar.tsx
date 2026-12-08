import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { formatDuration } from '@/lib/format';
import { GradientFill, Spacing, useColors } from '@/theme';

const HEIGHT = 4;
const THUMB = 14;

/**
 * A song's progress. Tap or drag along it to choose a place; the song moves
 * there when you let go. Screen readers can step it 10 seconds at a time.
 */
export function SeekBar({ position, duration, onSeek }: { position: number; duration: number; onSeek: (seconds: number) => void }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  // While dragging, the bar follows the finger instead of the song.
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? position;
  const fraction = duration > 0 ? Math.min(1, Math.max(0, shown / duration)) : 0;

  const at = (event: GestureResponderEvent) =>
    width > 0 ? Math.min(1, Math.max(0, event.nativeEvent.locationX / width)) * duration : 0;

  return (
    <View style={styles.wrap}>
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => duration > 0}
        onMoveShouldSetResponder={() => duration > 0}
        // Keep the drag even if the finger wanders onto the list below.
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => setDragging(at(e))}
        onResponderMove={(e) => setDragging(at(e))}
        onResponderRelease={(e) => {
          onSeek(at(e));
          setDragging(null);
        }}
        onResponderTerminate={() => setDragging(null)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Position in song"
        accessibilityValue={{ text: `${formatDuration(shown)} of ${formatDuration(duration)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onSeek(Math.min(duration, Math.max(0, position + (e.nativeEvent.actionName === 'increment' ? 10 : -10))))}>
        <View style={[styles.track, { backgroundColor: colors.surfaceStrong }]}>
          <View style={[styles.fill, GradientFill, { width: `${fraction * 100}%` }]} />
        </View>
        <View
          pointerEvents="none"
          style={[styles.thumb, { backgroundColor: colors.accent, boxShadow: '0px 2px 6px rgba(0, 0, 0, 0.25)', left: fraction * width - THUMB / 2 }, dragging !== null && styles.thumbActive]}
        />
      </View>
      <View style={styles.times}>
        <Text style={[styles.time, { color: colors.textSecondary }]}>{formatDuration(shown)}</Text>
        <Text style={[styles.time, { color: colors.textSecondary }]}>{duration > 0 ? formatDuration(duration) : '–:––'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  // A tall touch area around a thin bar, so it's easy to grab.
  touch: { height: 32, justifyContent: 'center' },
  track: { height: HEIGHT, borderRadius: HEIGHT / 2, overflow: 'hidden' },
  fill: { height: HEIGHT },
  thumb: { position: 'absolute', top: (32 - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2 },
  thumbActive: { transform: [{ scale: 1.3 }] },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
