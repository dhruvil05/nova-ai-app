import { requireOptionalNativeModule } from 'expo';
import type * as NotificationsModule from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getSetting, setSetting } from '@/db/settingsRepo';
import { nextTime, repeatTriggers, type Repeat } from '@/lib/repeat';

import { loadNotifications } from './loadNotifications';

// Reminders are local notifications scheduled with expo-notifications. Nothing
// is stored in the database: the system's schedule is the list of reminders,
// and each one carries its text and time in `data`. A copy goes into the
// database only when a backup is made.

const CHANNEL_ID = 'reminders';
const KIND = 'nova-reminder';

export interface Reminder {
  id: string;
  text: string;
  /** When it fires (next, if it repeats), in Unix milliseconds. */
  at: number;
  repeat?: Repeat;
}

let loading: Promise<typeof NotificationsModule> | null = null;

/**
 * expo-notifications' native code is only in app builds made after it was
 * added, not in an older development build or Expo Go. Importing it without
 * that code throws and logs an error, so check for the modules it loads
 * straight away (Expo Go has the first two but not the third).
 */
function nativeCodeAvailable() {
  return (
    !!requireOptionalNativeModule('ExpoPushTokenManager') &&
    !!requireOptionalNativeModule('ExpoNotificationScheduler') &&
    (process.env.EXPO_OS !== 'android' || !!requireOptionalNativeModule('ExpoTopicSubscriptionModule'))
  );
}

/**
 * Loads expo-notifications on first use, so an app build without its native
 * module only loses reminders instead of failing to start.
 */
function notifications() {
  if (!nativeCodeAvailable()) {
    return Promise.reject(
      new Error('Reminders need a newer build of Nova than the one installed on this phone. Make and install a new development build.')
    );
  }
  loading ??= (async () => {
    const Notifications = await loadNotifications();
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
    return Notifications;
  })().catch((error) => {
    loading = null;
    throw new Error(`Reminders are not available in this build of Nova. ${error instanceof Error ? error.message : ''}`.trim());
  });
  return loading;
}

/** Call at startup so reminders that fire while Nova is open still show a banner. */
export function initReminders() {
  notifications().catch(() => {});
}

/** Schedules a reminder, once or repeating. `exact` is false when Android may deliver it a few minutes late. */
export async function scheduleReminder(text: string, at: Date, repeat?: Repeat): Promise<{ id: string; exact: boolean }> {
  const Notifications = await notifications();
  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) {
    throw new Error('Notifications are turned off for Nova. Allow them in Android Settings → Apps → Nova → Notifications.');
  }
  let id: string;
  if (repeat) {
    // One notification per weekday, tied together by `group`, which is the reminder's id.
    id = `repeat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const data = { kind: KIND, text, at: at.getTime(), repeat, group: id };
    try {
      for (const [i, trigger] of repeatTriggers(repeat, at).entries()) {
        await Notifications.scheduleNotificationAsync({
          identifier: `${id}-${i}`,
          content: { title: 'Reminder', body: text, data },
          trigger: { ...trigger, channelId: CHANNEL_ID } as NotificationsModule.SchedulableNotificationTriggerInput,
        });
      }
    } catch (error) {
      // Not left half set, on only some of its days.
      await cancelReminder(id).catch(() => {});
      throw error;
    }
  } else {
    id = await Notifications.scheduleNotificationAsync({
      content: { title: 'Reminder', body: text, data: { kind: KIND, text, at: at.getTime() } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
    });
  }
  return { id, exact: (await Notifications.getExactAlarmPermissionsAsync()).granted };
}

export async function listReminders(): Promise<Reminder[]> {
  const Notifications = await notifications();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const reminders = new Map<string, Reminder>();
  for (const { identifier, content } of scheduled) {
    const data = content.data;
    if (data?.kind !== KIND) continue;
    const at = Number(data.at);
    const repeat = data.repeat as Repeat | undefined;
    const id = typeof data.group === 'string' ? data.group : identifier;
    reminders.set(id, {
      id,
      text: String(data.text ?? content.body ?? ''),
      at: repeat ? nextTime(repeat, new Date(at)).getTime() : at,
      ...(repeat && { repeat }),
    });
  }
  return [...reminders.values()].sort((a, b) => a.at - b.at);
}

export async function cancelReminder(id: string) {
  const Notifications = await notifications();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const parts = scheduled.filter((request) => request.content.data?.group === id).map((request) => request.identifier);
  for (const identifier of parts.length ? parts : [id]) await Notifications.cancelScheduledNotificationAsync(identifier);
}

/** Copies the reminders into the database, so a backup made next includes them. */
export async function saveRemindersForBackup(db: SQLiteDatabase) {
  const reminders = await listReminders().catch(() => null);
  await setSetting(db, 'reminders_backup', reminders && JSON.stringify(reminders));
}

/** After a restore: replaces the phone's reminders with the backup's. One-time reminders that have passed are left out. */
export async function restoreReminders(db: SQLiteDatabase) {
  const saved = await getSetting(db, 'reminders_backup');
  // Backups from before v0.8.0 have no reminders, so the phone's own stay.
  if (!saved) return;
  const reminders = JSON.parse(saved) as Reminder[];
  for (const reminder of await listReminders()) await cancelReminder(reminder.id);
  for (const { text, at, repeat } of reminders) {
    if (repeat || at > Date.now()) await scheduleReminder(text, new Date(at), repeat);
  }
}

/** Whether Android lets Nova fire reminders at the exact minute (the "Alarms & reminders" permission). */
export async function exactRemindersAllowed(): Promise<boolean> {
  const Notifications = await notifications();
  return (await Notifications.getExactAlarmPermissionsAsync()).granted;
}

/** Opens the system screen where the user can allow exact reminders. Resolves with the new state. */
export async function allowExactReminders(): Promise<boolean> {
  const Notifications = await notifications();
  return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
}
