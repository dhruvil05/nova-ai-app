import { checkRepeat, describeRepeat, nextTime, type Every, type Repeat } from '@/lib/repeat';
import { cancelReminder, listReminders, scheduleReminder } from '@/services/reminders';

import { friendlyTime, integerInput, localDateTime, shown, stringInput, type Tool } from './tool';

const EXACT_OFF =
  'Exact alarms are off for Nova, so Android may deliver this a few minutes late. The user can turn on "Exact reminder times" in Nova Settings.';
const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

/** Reads "2026-10-24 18:00" or "2026-10-24T18:00" as the phone's local time. */
function parseLocalTime(text: string): Date {
  const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})/);
  if (!match) throw new Error('"at" must look like 2026-10-24 18:00.');
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  // Date rolls over values that are out of range (31 Feb, 25:00), so check nothing moved.
  if (date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) {
    throw new Error(`"${text}" is not a real date and time.`);
  }
  return date;
}

const EVERY: Every[] = ['daily', 'weekly', 'monthly', 'yearly'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Reads "repeat" and "days"; "days" alone means weekly. */
function repeatInput(input: Record<string, unknown>): Repeat | undefined {
  const every = stringInput(input, 'repeat', { required: false, max: 20 }).toLowerCase();
  const list = Array.isArray(input.days) ? input.days : typeof input.days === 'string' ? input.days.split(/[\s,]+/).filter(Boolean) : [];
  if ((!every || every === 'none') && !list.length) return undefined;
  if (every && every !== 'none' && !EVERY.includes(every as Every)) throw new Error(`"repeat" must be one of ${EVERY.join(', ')}.`);
  const days = list.map((day) => {
    const index = DAYS.indexOf(String(day).toLowerCase().slice(0, 3));
    if (index < 0) throw new Error(`"days" must be from ${DAYS.join(', ')}.`);
    return index;
  });
  if (!days.length) return { every: every as Every };
  if (every === 'monthly' || every === 'yearly') throw new Error('"days" only works with a weekly reminder.');
  return { every: 'weekly', days: [...new Set(days)] };
}

export const reminderTools: Tool[] = [
  {
    name: 'set_reminder',
    description:
      'Schedules a notification on the phone that reminds the user of something. Give either "at" (a local date and time) or "in_minutes". Use the current time from your instructions to work out "at" for requests like "tomorrow at 9". For requests like "every Monday" or "daily", set "repeat" too, with "at" as the first time.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What to remind the user about, e.g. "Pay the electricity bill".' },
        at: { type: 'string', description: 'Local date and time as "YYYY-MM-DD HH:mm", 24-hour clock.' },
        in_minutes: { type: 'integer', description: 'Minutes from now, for requests like "in 20 minutes".' },
        repeat: { type: 'string', enum: EVERY, description: 'Leave out for a reminder that fires once.' },
        days: {
          type: 'array',
          items: { type: 'string', enum: DAYS },
          description: 'For weekly reminders on certain days, e.g. ["mon","wed"]; ["mon","tue","wed","thu","fri"] for weekdays.',
        },
      },
      required: ['text'],
    },
    icon: 'reminder',
    lockedOk: true,
    label: (input, result) =>
      result ? `Reminder set for ${shown(result.when)}: ${shown(input.text)}` : `Setting a reminder: ${shown(input.text)}`,
    run: async (input) => {
      const text = stringInput(input, 'text', { max: 200 });
      const at = stringInput(input, 'at', { required: false, max: 40 });
      const minutes = integerInput(input, 'in_minutes', { min: 1, max: MAX_AHEAD_MS / 60_000 });
      let date: Date;
      if (at) date = parseLocalTime(at);
      else if (minutes !== undefined) date = new Date(Date.now() + minutes * 60_000);
      else throw new Error('Give either "at" or "in_minutes".');
      const repeat = repeatInput(input);
      if (repeat) {
        checkRepeat(repeat, date);
        const next = nextTime(repeat, date);
        const { id, exact } = await scheduleReminder(text, date, repeat);
        // Android starts a repeating reminder at its next matching time; it can't be told to wait.
        const early = next.getTime() < date.getTime() - 60_000 && next.toDateString() !== date.toDateString();
        const notes = [
          early && `It starts on ${friendlyTime(next.getTime())}, earlier than asked: repeating reminders can't be set to begin later. Tell the user.`,
          !exact && EXACT_OFF,
        ].filter(Boolean);
        return {
          scheduled: true,
          id,
          at: localDateTime(next.getTime()),
          when: describeRepeat(repeat, date),
          repeats: true,
          ...(notes.length && { note: notes.join(' ') }),
        };
      }
      if (date.getTime() <= Date.now()) throw new Error(`${localDateTime(date.getTime())} has already passed.`);
      if (date.getTime() - Date.now() > MAX_AHEAD_MS) throw new Error('Reminders can be at most a year ahead.');

      const { id, exact } = await scheduleReminder(text, date);
      return {
        scheduled: true,
        id,
        at: localDateTime(date.getTime()),
        when: friendlyTime(date.getTime()),
        ...(!exact && { note: EXACT_OFF }),
      };
    },
  },
  {
    name: 'list_reminders',
    description: 'Lists the reminders that are scheduled and have not fired yet, soonest first, with their ids. For repeating ones, "at" is the next time.',
    inputSchema: { type: 'object', properties: {} },
    icon: 'reminder',
    readsOnly: true,
    label: (_input, result) =>
      result ? `Checked reminders · ${result.count === 0 ? 'none scheduled' : `${result.count} scheduled`}` : 'Checking reminders',
    run: async () => {
      const reminders = await listReminders();
      return {
        count: reminders.length,
        reminders: reminders.map((r) => ({ id: r.id, text: r.text, at: localDateTime(r.at), ...(r.repeat && { repeats: describeRepeat(r.repeat, new Date(r.at)) }) })),
      };
    },
  },
  {
    name: 'cancel_reminder',
    description: 'Deletes a scheduled reminder by its id from list_reminders or set_reminder. The user is asked to confirm first.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The id of the reminder.' },
      },
      required: ['id'],
    },
    icon: 'reminder',
    label: (_input, result) => (result ? `Deleted reminder: ${shown(result.text)}` : 'Deleting a reminder'),
    confirm: async (input) => {
      const id = stringInput(input, 'id', { max: 200 });
      const reminder = (await listReminders()).find((r) => r.id === id);
      // A missing reminder needs no confirmation; run() reports the error.
      return reminder ? { title: 'Delete reminder?', message: `“${reminder.text}” ${reminder.repeat ? describeRepeat(reminder.repeat, new Date(reminder.at)) : `on ${friendlyTime(reminder.at)}`}`, action: 'Delete' } : null;
    },
    run: async (input) => {
      const id = stringInput(input, 'id', { max: 200 });
      const reminder = (await listReminders()).find((r) => r.id === id);
      if (!reminder) throw new Error('There is no scheduled reminder with that id. It may have fired already.');
      await cancelReminder(id);
      return { cancelled: true, text: reminder.text };
    },
  },
];
