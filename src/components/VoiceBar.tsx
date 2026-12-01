import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useVoiceStore, type VoicePhase } from '@/store/voiceStore';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';

const PHASE_LABEL: Record<VoicePhase, string> = {
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
};

/**
 * Shown in place of the message box during a voice conversation: what Nova
 * is doing, the words heard so far, hands-free on or off, and a way to stop.
 */
export function VoiceBar() {
  const colors = useColors();
  const phase = useVoiceStore((s) => s.phase) ?? 'listening';
  const heard = useVoiceStore((s) => s.heard);
  const handsFree = useVoiceStore((s) => s.handsFree);
  const { end, skip, setHandsFree } = useVoiceStore.getState();

  return (
    <View style={[styles.bar, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={[styles.orb, { backgroundColor: phase === 'listening' ? colors.accent : colors.surfaceStrong }]}>
          {phase === 'thinking' ? (
            <ActivityIndicator color={colors.textSecondary} />
          ) : (
            <Icon name={phase === 'listening' ? 'mic' : 'voice'} size={24} color={phase === 'listening' ? colors.onAccent : colors.accent} />
          )}
        </View>
        <View style={styles.text}>
          <Text style={[styles.phase, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
            {PHASE_LABEL[phase]}
          </Text>
          <Text style={[styles.heard, { color: heard ? colors.text : colors.textSecondary }]} numberOfLines={3}>
            {phase === 'listening'
              ? heard || 'Speak now. Say “stop” to end.'
              : phase === 'speaking'
                ? 'Tap Skip to talk again.'
                : heard}
          </Text>
        </View>
        {phase === 'speaking' && (
          <Pressable onPress={skip} hitSlop={8} accessibilityRole="button" accessibilityLabel="Skip the spoken reply" style={styles.skip}>
            <Text style={[styles.skipText, { color: colors.accent }]}>Skip</Text>
          </Pressable>
        )}
        <Pressable
          onPress={end}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="End voice conversation"
          style={({ pressed }) => [styles.end, { backgroundColor: pressed ? colors.dangerSurface : colors.background }]}>
          <Icon name="close" size={20} color={colors.danger} />
        </Pressable>
      </View>
      <Pressable
        onPress={() => setHandsFree(!handsFree)}
        accessibilityRole="switch"
        accessibilityState={{ checked: handsFree }}
        accessibilityLabel="Hands-free: keep listening after each reply"
        style={styles.handsFree}>
        <View style={[styles.toggle, { backgroundColor: handsFree ? colors.accent : colors.surfaceStrong }]}>
          <View style={[styles.knob, { backgroundColor: colors.onAccent }, handsFree && styles.knobOn]} />
        </View>
        <Text style={[styles.handsFreeText, { color: colors.textSecondary }]}>
          {handsFree ? 'Hands-free: keeps listening after each reply' : 'One question, then stop'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.sm },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderRadius: Radius.lg, padding: Spacing.md },
  orb: { width: 48, height: 48, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  phase: { fontSize: 13, fontWeight: '600' },
  heard: { fontSize: 16, lineHeight: 22 },
  skip: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
  skipText: { fontSize: 15, fontWeight: '700' },
  end: { width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  handsFree: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xs },
  toggle: { width: 34, height: 20, borderRadius: 10, padding: 2, justifyContent: 'center' },
  knob: { width: 16, height: 16, borderRadius: 8 },
  knobOn: { transform: [{ translateX: 14 }] },
  handsFreeText: { fontSize: 13 },
});
