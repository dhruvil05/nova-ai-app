import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Row, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { getUpdate, restartIntoUpdate } from '@/services/appUpdates';
import { allowExactReminders, exactRemindersAllowed } from '@/services/reminders';
import { PageWidth, Spacing, useColors } from '@/theme';

/** Exact reminder times (Android), the version, and checking for a newer one. */
export default function RemindersUpdatesScreen() {
  const colors = useColors();
  // null until known, or when this build has no reminders.
  const [exactReminders, setExactReminders] = useState<boolean | null>(null);
  // What the last check for an update found.
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      exactRemindersAllowed().then(setExactReminders, () => setExactReminders(null));
    }, [])
  );

  const allowExact = async () => {
    setExactReminders(await allowExactReminders().catch(() => null));
  };

  const checkForUpdate = async () => {
    setUpdateStatus('Checking…');
    try {
      if (!(await getUpdate())) return setUpdateStatus('Nova is up to date.');
      setUpdateStatus('Ready. It’s used the next time Nova starts.');
      if (await confirm('Update ready', 'Restart Nova now to use it?', 'Restart')) await restartIntoUpdate();
    } catch (error) {
      setUpdateStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      {process.env.EXPO_OS === 'android' && (
        <Section
          title="Reminders"
          footer="Lets reminders arrive at the exact minute. Without it, Android may deliver them a few minutes late to save battery.">
          <Row
            first
            icon="reminder"
            title="Exact reminder times"
            value={exactReminders === null ? 'Unavailable' : exactReminders ? 'On' : 'Off'}
            chevron={exactReminders === false}
            onPress={exactReminders === false ? allowExact : undefined}
          />
        </Section>
      )}

      <Section title="Updates" footer="Small updates download by themselves when Nova opens and are used from the next start.">
        <Row first title="Version" value={Constants.expoConfig?.version ?? ''} />
        <Row
          icon="refresh"
          title="Check for updates"
          subtitle={updateStatus ?? undefined}
          onPress={updateStatus === 'Checking…' ? undefined : checkForUpdate}
        />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
});
