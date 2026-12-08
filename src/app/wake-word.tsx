import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Chip, Field, Row, Section, Toggle } from '@/components/ui';
import { VoiceIdSection } from '@/components/VoiceIdSection';
import { batteryGuideFor } from '@/lib/batteryGuide';
import { confirm } from '@/lib/confirm';
import { pickWakeWordFile, removeWakeWordFile } from '@/services/wakeWordFile';
import { useVoiceIdStore } from '@/store/voiceIdStore';
import { SENSITIVITIES, useWakeWordStore, WAKE_LABEL } from '@/store/wakeWordStore';
import { Spacing, useColors } from '@/theme';

import { NovaWakeWord } from '../../modules/wake-word';

const CONSOLE_URL = 'https://console.picovoice.ai/';
const KILL_GUIDE_URL = 'https://dontkillmyapp.com/';

/** The phone's maker, such as "samsung", on Android. */
function phoneBrand(): string | undefined {
  const constants = Platform.constants as { Brand?: string; Manufacturer?: string };
  return constants.Brand || constants.Manufacturer;
}

/** Lock-screen voice settings (spec §9.2–9.4): on/off, wake phrase, sensitivity, AccessKey, and keeping Nova awake. */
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

  const status = !enabled ? 'Off' : running ? (paused ? 'Paused while Nova listens' : 'Listening') : 'Starting…';

  const saveKey = async () => {
    await useWakeWordStore.getState().saveKey(db, key);
    setKey('');
    setEditingKey(false);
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

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Section
        title="Wake word"
        footer={`Say "${phrase}" with the screen off and Nova answers out loud. Listening for the word happens on the phone; nothing is sent anywhere until you say it. A notification shows while it's on.`}>
        <Row
          first
          icon="voice"
          title={`Listen for "${phrase}"`}
          subtitle={status}
          right={
            <Toggle
              value={enabled}
              disabled={!hasKey && !enabled}
              onValueChange={(on) => void (on ? useWakeWordStore.getState().enable(db) : useWakeWordStore.getState().disable(db))}
              accessibilityLabel={`Listen for ${phrase}`}
            />
          }
        />
      </Section>
      {error && <Text style={[styles.text, { color: colors.danger }]}>{error}</Text>}

      <Section
        title="Wake phrase"
        footer={`To use "Hey Nova": in the Picovoice Console, open Porcupine, type the phrase, choose English and Android, train it and download the .ppn file. Then import it here.`}>
        <Row first title={custom ? custom.phrase : WAKE_LABEL} subtitle={custom ? 'Your own wake word' : 'Built in'} selected />
        <Row title={custom ? 'Import a different .ppn file' : 'Import your own wake word (.ppn)'} chevron onPress={importWord} />
        {custom && <Row title={`Go back to "${WAKE_LABEL}"`} destructive onPress={useJarvis} />}
      </Section>
      {fileError && <Text style={[styles.text, { color: colors.danger }]}>{fileError}</Text>}

      <Section title="Sensitivity" footer={SENSITIVITIES.find((s) => Math.abs(s.value - sensitivity) < 0.01)?.hint}>
        <View style={styles.chips}>
          {SENSITIVITIES.map((level) => (
            <Chip
              key={level.value}
              label={level.label}
              selected={Math.abs(level.value - sensitivity) < 0.01}
              onPress={() => void useWakeWordStore.getState().setSensitivity(db, level.value)}
            />
          ))}
        </View>
      </Section>

      <VoiceIdSection hasKey={hasKey} />

      <Section
        title="Picovoice AccessKey"
        footer="The wake word uses Picovoice Porcupine, free for personal use. Create a free account in the Picovoice Console, copy your AccessKey and paste it here. It's kept in this phone's secure storage.">
        {hasKey && !editingKey ? (
          <>
            <Row first icon="check" title="AccessKey saved" />
            <Row title="Replace AccessKey" chevron onPress={() => setEditingKey(true)} />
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

      <Section
        title="Keep Nova awake"
        footer="Android puts apps to sleep to save battery, which stops the wake word. Let Nova run without battery limits.">
        <Row
          first
          icon="sparkles"
          title="Battery optimisation"
          value={batteryFree === null ? '' : batteryFree ? 'Off for Nova' : 'On — tap to turn off'}
          chevron={!batteryFree}
          onPress={batteryFree ? undefined : () => NovaWakeWord?.openBatterySettings()}
        />
        <Row title="Nova's app settings" subtitle="Autostart, background and battery options" chevron onPress={() => NovaWakeWord?.openAppSettings()} />
      </Section>

      {guide && (
        <Section title={`Also on ${guide.name} phones`} footer="Menu names differ a little between phones and versions.">
          <View style={styles.box}>
            {guide.steps.map((step, i) => (
              <Text key={step} style={[styles.step, { color: colors.text }]}>
                {i + 1}. {step}
              </Text>
            ))}
          </View>
          <Row title="More help for your phone" subtitle="dontkillmyapp.com" chevron onPress={() => void Linking.openURL(KILL_GUIDE_URL)} />
        </Section>
      )}
      {!guide && (
        <Section>
          <Row first title="Steps for other phone brands" subtitle="dontkillmyapp.com" chevron onPress={() => void Linking.openURL(KILL_GUIDE_URL)} />
        </Section>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  content: { padding: Spacing.lg, gap: Spacing.xl },
  text: { fontSize: 15, lineHeight: 21 },
  box: { padding: Spacing.md, gap: Spacing.md },
  chips: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md },
  step: { fontSize: 15, lineHeight: 22 },
});
