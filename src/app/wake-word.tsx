import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Text } from '@/components/Text';
import { Button, Field, Hero, Row, Section, Segmented, Toggle } from '@/components/ui';
import { VoiceIdSection } from '@/components/VoiceIdSection';
import { batteryGuideFor } from '@/lib/batteryGuide';
import { confirm } from '@/lib/confirm';
import { pickWakeWordFile, removeWakeWordFile } from '@/services/wakeWordFile';
import { useVoiceIdStore } from '@/store/voiceIdStore';
import { SENSITIVITIES, useWakeWordStore, WAKE_LABEL } from '@/store/wakeWordStore';
import { PageWidth, Radius, Spacing, Type, useColors } from '@/theme';

import { NovaWakeWord } from '../../modules/wake-word';

const CONSOLE_URL = 'https://console.picovoice.ai/';
const KILL_GUIDE_URL = 'https://dontkillmyapp.com/';

/** The phone's maker, such as "samsung", on Android. */
function phoneBrand(): string | undefined {
  const constants = Platform.constants as { Brand?: string; Manufacturer?: string } | undefined;
  return constants?.Brand || constants?.Manufacturer;
}

/** The parts of this page that stay folded away until they're tapped. */
type Panel = 'key' | 'voice' | 'phrase' | 'help';

/** Bar heights of the sound wave on the green card, as parts of its height. */
const WAVE = Array.from({ length: 36 }, (_, i) => 0.15 + 0.85 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.17)));

/** Lock-screen voice settings (spec §9.2–9.4): on/off, what's left to set up, sensitivity, wake phrase, and help for the phone's brand. */
export default function WakeWordScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const { available, enabled, running, paused, hasKey, custom, sensitivity, error } = useWakeWordStore();
  const phrase = custom?.phrase ?? WAKE_LABEL;
  const [key, setKey] = useState('');
  const [editingKey, setEditingKey] = useState(false);
  const [batteryFree, setBatteryFree] = useState<boolean | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const guide = batteryGuideFor(phoneBrand());
  const [panel, setPanel] = useState<Panel | null>(null);
  const show = (next: Panel) => setPanel((now) => (now === next ? null : next));
  const voiceId = useVoiceIdStore();

  useFocusEffect(
    useCallback(() => {
      void useWakeWordStore.getState().load(db);
      void useVoiceIdStore.getState().load(db);
      // Coming back from the phone's battery settings shows the new state.
      setBatteryFree(NovaWakeWord?.isIgnoringBatteryOptimizations() ?? null);
    }, [db])
  );

  if (!available) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          {process.env.EXPO_OS === 'android'
            ? 'The wake word needs a newer build of Nova than the one installed on this phone.'
            : 'The wake word works in the Android app.'}
        </Text>
      </View>
    );
  }

  const status = !enabled ? 'Off' : running ? (paused ? 'Paused while Nova listens' : 'On, even with the screen off') : 'Starting…';

  const saveKey = async () => {
    await useWakeWordStore.getState().saveKey(db, key);
    setKey('');
    setEditingKey(false);
    setPanel(null);
  };

  const importWord = async () => {
    setFileError(null);
    try {
      const picked = await pickWakeWordFile(custom);
      if (picked) await useWakeWordStore.getState().setCustom(db, picked);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : String(e));
    }
  };

  const useJarvis = async () => {
    if (!custom) return;
    if (!(await confirm(`Go back to "${WAKE_LABEL}"?`, `"${custom.phrase}" will be removed from Nova.`, 'Remove'))) return;
    await removeWakeWordFile(custom);
    await useWakeWordStore.getState().setCustom(db, null);
  };

  const steps = [
    { done: hasKey, title: 'Access key', value: 'Saved', action: 'Add', panel: 'key' as const },
    {
      done: !!batteryFree,
      title: 'Battery limits',
      value: 'Off for Nova',
      action: 'Turn off',
      onPress: () => NovaWakeWord?.openBatterySettings(),
    },
    // Left out until it's known, and on phones that can't do it.
    ...(voiceId.available ? [{ done: voiceId.hasProfile, title: 'Your voice only', value: 'On', action: 'Set up', panel: 'voice' as const }] : []),
  ];
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Hero>
        <View style={styles.heroRow}>
          <View style={styles.heroText}>
            <Text style={[Type.title, { color: colors.onPrimary }]}>Say “{phrase}”</Text>
            <Text style={[styles.text, { color: colors.onPrimaryMuted }]} accessibilityLiveRegion="polite">
              {!hasKey && !enabled ? 'Add an access key to turn it on' : status}
            </Text>
          </View>
          <Toggle
            onHero
            value={enabled}
            disabled={!hasKey && !enabled}
            onValueChange={(on) => void (on ? useWakeWordStore.getState().enable(db) : useWakeWordStore.getState().disable(db))}
            accessibilityLabel={`Listen for ${phrase}`}
          />
        </View>
        <View style={styles.wave} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {WAVE.map((height, i) => (
            <View key={i} style={[styles.bar, { height: `${height * 100}%`, backgroundColor: enabled ? colors.lime : 'rgba(255, 255, 255, 0.3)' }]} />
          ))}
        </View>
      </Hero>
      {error && <Text style={[styles.text, { color: colors.danger }]}>{error}</Text>}

      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <Text style={[Type.label, styles.cardTitle, { color: colors.text }]}>
          Setup, {doneCount} of {steps.length} done
        </Text>
        {steps.map((step) => {
          const press = step.panel ? () => show(step.panel) : step.onPress;
          return (
            <Pressable
              key={step.title}
              onPress={press}
              disabled={step.done && !step.panel}
              accessibilityRole="button"
              accessibilityLabel={`${step.title}, ${step.done ? step.value : 'not done'}`}
              accessibilityState={step.panel ? { expanded: panel === step.panel } : undefined}
              style={({ pressed }) => [styles.setup, pressed && { opacity: 0.6 }]}>
              <View style={[styles.tick, step.done ? { backgroundColor: colors.lime } : { borderWidth: 2, borderColor: colors.borderStrong }]}>
                {step.done && <Icon name="check" size={16} color={colors.ink} />}
              </View>
              <Text style={[styles.setupTitle, { color: colors.text }]}>{step.title}</Text>
              {step.done ? (
                <>
                  <Text style={[Type.subhead, { color: colors.textSecondary }]}>{step.value}</Text>
                  {step.panel && <Icon name={panel === step.panel ? 'chevronUp' : 'chevronDown'} size={20} color={colors.textTertiary} />}
                </>
              ) : (
                <View style={[styles.setupAction, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.setupActionText, { color: colors.onPrimary }]}>{step.action}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      {panel === 'key' && (
        <Section
          title="Picovoice AccessKey"
          footer="The wake word uses Picovoice Porcupine, free for personal use. Create a free account in the Picovoice Console, copy your AccessKey and paste it here. It's kept in this phone's secure storage.">
          {hasKey && !editingKey ? (
            <>
              <Row first title="Replace AccessKey" chevron onPress={() => setEditingKey(true)} />
              <Row title="Remove AccessKey" destructive onPress={() => void useWakeWordStore.getState().saveKey(db, '')} />
            </>
          ) : (
            <View style={styles.box}>
              <Field
                label="AccessKey"
                value={key}
                onChangeText={setKey}
                placeholder="Paste your AccessKey"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button title="Save" onPress={saveKey} disabled={!key.trim()} />
              <Button title="Open Picovoice Console" variant="secondary" onPress={() => void Linking.openURL(CONSOLE_URL)} />
            </View>
          )}
        </Section>
      )}

      {/* Stays open while it's learning the voice or has something to say. */}
      {(panel === 'voice' || voiceId.enrolling || !!voiceId.error) && <VoiceIdSection hasKey={hasKey} />}

      <Section title="Sensitivity" footer={SENSITIVITIES.find((s) => Math.abs(s.value - sensitivity) < 0.01)?.hint}>
        <View style={styles.box}>
          <Segmented<number>
            options={SENSITIVITIES}
            value={SENSITIVITIES.find((s) => Math.abs(s.value - sensitivity) < 0.01)?.value ?? null}
            onChange={(value) => void useWakeWordStore.getState().setSensitivity(db, value)}
          />
        </View>
      </Section>

      <Section
        footer={`Say "${phrase}" with the screen off and Nova answers out loud. Listening for the word happens on your phone. Nothing is sent until you say it. A notification shows while it's on.`}>
        <Row first title="Wake phrase" value={phrase} expanded={panel === 'phrase'} onPress={() => show('phrase')} />
        {panel === 'phrase' && (
          <>
            <Text style={[Type.subhead, styles.note, { color: colors.textSecondary }]}>
              To use “Hey Nova”: in the Picovoice Console, open Porcupine, type the phrase, choose English and Android, train it and download the
              .ppn file. Then import it here.
            </Text>
            <Row title={custom ? 'Import a different .ppn file' : 'Import your own wake word (.ppn)'} chevron onPress={importWord} />
            {custom && <Row title={`Go back to "${WAKE_LABEL}"`} destructive onPress={useJarvis} />}
            {fileError && <Text style={[styles.text, styles.note, { color: colors.danger }]}>{fileError}</Text>}
          </>
        )}
        {voiceId.available === false && (
          <Row
            title="Voice ID isn’t available"
            subtitle="It needs Android 13 or later. While the phone is locked, Nova asks for your fingerprint for private requests instead."
          />
        )}
        <Row title="Nova’s app settings" subtitle="Autostart, background and battery options" chevron onPress={() => NovaWakeWord?.openAppSettings()} />
        {guide ? (
          <>
            <Row title={`Help for ${guide.name} phones`} expanded={panel === 'help'} onPress={() => show('help')} />
            {panel === 'help' && (
              <>
                <View style={styles.steps}>
                  <Text style={[Type.subhead, { color: colors.textSecondary }]}>
                    Android puts apps to sleep to save battery, which stops the wake word. Menu names differ a little between phones and versions.
                  </Text>
                  {guide.steps.map((step, i) => (
                    <Text key={step} style={[styles.step, { color: colors.text }]}>
                      {i + 1}. {step}
                    </Text>
                  ))}
                </View>
                <Row title="More help for your phone" subtitle="dontkillmyapp.com" chevron onPress={() => void Linking.openURL(KILL_GUIDE_URL)} />
              </>
            )}
          </>
        ) : (
          <Row title="Steps for other phone brands" subtitle="dontkillmyapp.com" chevron onPress={() => void Linking.openURL(KILL_GUIDE_URL)} />
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  heroText: { flex: 1, gap: 2 },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  bar: { width: 4, borderRadius: 2 },
  card: { borderRadius: Radius.lg, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  cardTitle: { paddingVertical: Spacing.sm },
  setup: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 56 },
  tick: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  setupTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  setupAction: { borderRadius: Radius.pill, minHeight: 40, paddingHorizontal: Spacing.lg, justifyContent: 'center' },
  setupActionText: { fontSize: 15, fontWeight: '600' },
  text: { fontSize: 15, lineHeight: 21 },
  box: { padding: Spacing.lg, gap: Spacing.md },
  note: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  steps: { gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  step: { fontSize: 15, lineHeight: 22 },
});
