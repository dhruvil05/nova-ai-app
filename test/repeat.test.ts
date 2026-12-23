import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { SQLiteDatabase } from 'expo-sqlite';

import { executeTool } from '@/ai/tools';
import { migrate } from '@/db/migrate';
import { setSetting } from '@/db/settingsRepo';
import { checkRepeat, describeRepeat, nextTime } from '@/lib/repeat';
import { listReminders, restoreReminders, saveRemindersForBackup, scheduleReminder } from '@/services/reminders';

import { openTestDatabase } from './sqlite';

// Repeating reminders, against a stand-in for Android's notification schedule.

type Request = { identifier: string; content: { data: Record<string, unknown>; body: string }; trigger: Record<string, unknown> };
let mockSchedule: Request[] = [];
let mockFailAt = Infinity;

jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock('@/lib/secrets', () => ({ getSearchKey: async () => '' }));
jest.mock('@/services/loadNotifications', () => ({ loadNotifications: async () => mockNotifications }));
const mockNotifications = {
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => {},
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: async () => ({ granted: true }),
  getExactAlarmPermissionsAsync: async () => ({ granted: true }),
  scheduleNotificationAsync: async (request: Request) => {
    if (mockSchedule.length >= mockFailAt) throw new Error('no room');
    const identifier = request.identifier ?? `once-${mockSchedule.length}`;
    // Stored as JSON by the system.
    mockSchedule.push(JSON.parse(JSON.stringify({ ...request, identifier })));
    return identifier;
  },
  getAllScheduledNotificationsAsync: async () => [...mockSchedule],
  cancelScheduledNotificationAsync: async (id: string) => {
    mockSchedule = mockSchedule.filter((r) => r.identifier !== id);
  },
};

let db: SQLiteDatabase;
const run = (name: string, input: Record<string, unknown>) => executeTool({ id: '1', name, input }, { db, conversationId: 1 }, async () => true);

beforeEach(async () => {
  mockSchedule = [];
  mockFailAt = Infinity;
  db = openTestDatabase();
  await migrate(db);
});

describe('when a repeating reminder fires next', () => {
  const now = new Date(2026, 11, 22, 10, 0); // a Tuesday
  test('daily, weekly, monthly and yearly', () => {
    expect(nextTime({ every: 'daily' }, new Date(2026, 11, 1, 9, 0), now)).toEqual(new Date(2026, 11, 23, 9, 0));
    expect(nextTime({ every: 'daily' }, new Date(2026, 11, 1, 18, 0), now)).toEqual(new Date(2026, 11, 22, 18, 0));
    expect(nextTime({ every: 'weekly', days: [1, 5] }, new Date(2026, 11, 1, 9, 0), now)).toEqual(new Date(2026, 11, 25, 9, 0));
    expect(nextTime({ every: 'weekly' }, new Date(2026, 11, 15, 9, 0), now)).toEqual(new Date(2026, 11, 29, 9, 0));
    expect(nextTime({ every: 'monthly' }, new Date(2026, 5, 5, 9, 0), now)).toEqual(new Date(2027, 0, 5, 9, 0));
    expect(nextTime({ every: 'yearly' }, new Date(2026, 2, 14, 9, 0), now)).toEqual(new Date(2027, 2, 14, 9, 0));
  });

  test('said in words, and dates some months lack are refused', () => {
    const at = new Date(2026, 11, 31, 9, 0);
    expect(describeRepeat({ every: 'weekly', days: [5, 1] }, at)).toMatch(/^every Monday and Friday at 9:00/);
    expect(describeRepeat({ every: 'weekly', days: [1, 2, 3, 4, 5] }, at)).toMatch(/^every weekday at/);
    expect(() => checkRepeat({ every: 'monthly' }, at)).toThrow(/day 1 to 28/);
    expect(() => checkRepeat({ every: 'yearly' }, new Date(2028, 1, 29))).toThrow(/29 February/);
    expect(() => checkRepeat({ every: 'daily' }, at)).not.toThrow();
  });
});

describe('the reminder tools', () => {
  test('several days are one reminder: listed once, and cancelled together', async () => {
    const set = await run('set_reminder', { text: 'Gym', at: '2026-01-05 07:00', days: ['mon', 'wed'] });
    expect(set).toMatchObject({ scheduled: true, repeats: true, when: expect.stringMatching(/every Monday and Wednesday/) });
    // 1 = Sunday in notifications.
    expect(mockSchedule.map((r) => r.trigger)).toMatchObject([
      { type: 'weekly', weekday: 2, hour: 7, minute: 0, channelId: 'reminders' },
      { type: 'weekly', weekday: 4, hour: 7, minute: 0 },
    ]);
    const list = await run('list_reminders', {});
    expect(list).toMatchObject({ count: 1, reminders: [{ id: set.id, text: 'Gym' }] });
    expect(await run('cancel_reminder', { id: set.id })).toMatchObject({ cancelled: true });
    expect(mockSchedule).toEqual([]);
  });

  test('a one-time reminder still fires once and can’t be in the past', async () => {
    expect(await run('set_reminder', { text: 'Call', in_minutes: 20 })).toMatchObject({ scheduled: true });
    expect(mockSchedule[0].trigger).toMatchObject({ type: 'date' });
    expect(await run('set_reminder', { text: 'Call', at: '2020-01-01 09:00' })).toMatchObject({ error: expect.stringMatching(/already passed/) });
  });

  test('failing partway leaves none of its days set', async () => {
    mockFailAt = 1;
    expect(await run('set_reminder', { text: 'Gym', at: '2026-01-05 07:00', days: ['mon', 'wed'] })).toHaveProperty('error');
    expect(mockSchedule).toEqual([]);
  });
});

test('a backup carries the reminders, and restoring replaces the phone’s own', async () => {
  await scheduleReminder('Rent', new Date(2026, 0, 5, 9, 0), { every: 'monthly' });
  await scheduleReminder('Soon', new Date(Date.now() + 3_600_000));
  await saveRemindersForBackup(db);
  mockSchedule = [];
  await scheduleReminder('Only on the new phone', new Date(Date.now() + 3_600_000));
  await restoreReminders(db);
  expect((await listReminders()).map((r) => [r.text, r.repeat?.every]).sort()).toEqual([['Rent', 'monthly'], ['Soon', undefined]]);

  // An older backup says nothing about reminders, so they stay.
  await setSetting(db, 'reminders_backup', null);
  await restoreReminders(db);
  expect(await listReminders()).toHaveLength(2);
});
