import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useVoiceStore, type VoicePhase } from '@/store/voiceStore';
import { GradientFill, Radius, Spacing, useColors } from '@/theme';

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
    <View style={[styles.bar, { backgroundColor: colors.background }]}>
      <View style={[styles.card, { backgroundColor: colors.surface, boxShadow: colors.shadowStrong }]}>
        <View style={[styles.orb, phase === 'listening' ? [GradientFill, styles.orbGlow] : { backgroundColor: colors.accentSoft }]}>
          {phase === 'thinking' ? (
            <ActivityIndicator color={colors.accent} />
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
          style={({ pressed }) => [styles.end, { backgroundColor: colors.dangerSurface }, pressed && { transform: [{ scale: 0.9 }] }]}>
          <Icon name="close" size={20} color={colors.danger} />
        </Pressable>
      </View>
      <Pressable
        onPress={() => setHandsFree(!handsFree)}
        accessibilityRole="switch"
        accessibilityState={{ checked: handsFree }}
        accessibilityLabel="Hands-free: keep listening after each reply"
        style={styles.handsFree}>
        <View style={[styles.toggle, handsFree ? GradientFill : { backgroundColor: colors.surfaceStrong }]}>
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
  bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.xs, paddingBottom: Spacing.md, gap: Spacing.sm },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderRadius: Radius.xl, padding: Spacing.md },
  orbGlow: { boxShadow: '0px 0px 0px 6px rgba(113, 88, 245, 0.18), 0px 6px 18px rgba(113, 88, 245, 0.45)' },
  orb: { width: 52, height: 52, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  phase: { fontSize: 13, fontWeight: '600' },
  heard: { fontSize: 16, lineHeight: 22 },
  skip: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
  skipText: { fontSize: 15, fontWeight: '700' },
  end: { width: 42, height: 42, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  handsFree: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xs },
  toggle: { width: 40, height: 24, borderRadius: 12, padding: 2, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10 },
  knobOn: { transform: [{ translateX: 16 }] },
  handsFreeText: { fontSize: 13 },
});
