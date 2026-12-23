// How a reminder repeats. Kept apart from notifications so the dates can be tested.

export type Every = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Repeat {
  every: Every;
  /** For weekly: the days it fires on, 0 = Sunday to 6 = Saturday. */
  days?: number[];
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The days a weekly reminder fires on: those chosen, or the day of its first time. */
const weekdays = (repeat: Repeat, at: Date) => (repeat.days?.length ? repeat.days : [at.getDay()]);

/** Throws if some months or years don't have the date, which Android would move to another day. */
export function checkRepeat(repeat: Repeat, at: Date) {
  if (repeat.every === 'monthly' && at.getDate() > 28) {
    throw new Error('A monthly reminder must be on day 1 to 28, since some months are shorter. Ask the user which day to use.');
  }
  if (repeat.every === 'yearly' && at.getMonth() === 1 && at.getDate() === 29) {
    throw new Error('A yearly reminder can’t be on 29 February. Ask the user whether to use 28 February or 1 March.');
  }
}

/** The next time a reminder first set for `at` fires after `now`. Only its time of day and day matter, as Android repeats it. */
export function nextTime(repeat: Repeat, at: Date, now = new Date()): Date {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), at.getHours(), at.getMinutes());
  if (repeat.every === 'monthly' || repeat.every === 'yearly') {
    next.setDate(at.getDate());
    if (repeat.every === 'yearly') next.setMonth(at.getMonth(), at.getDate());
    if (next <= now) {
      if (repeat.every === 'yearly') next.setFullYear(next.getFullYear() + 1);
      else next.setMonth(next.getMonth() + 1);
    }
    return next;
  }
  const days = repeat.every === 'weekly' ? weekdays(repeat, at) : null;
  while (next <= now || (days && !days.includes(next.getDay()))) next.setDate(next.getDate() + 1);
  return next;
}

/** The repeat in words, such as "every Monday and Friday at 9:00 am". */
export function describeRepeat(repeat: Repeat, at: Date): string {
  const time = at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (repeat.every === 'daily') return `every day at ${time}`;
  if (repeat.every === 'monthly') return `every month on day ${at.getDate()} at ${time}`;
  if (repeat.every === 'yearly') return `every year on ${at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })} at ${time}`;
  const days = [...weekdays(repeat, at)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (days.length === 7) return `every day at ${time}`;
  if (days.join() === '1,2,3,4,5') return `every weekday at ${time}`;
  const names = days.map((day) => DAY_NAMES[day]);
  return `every ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} at ${time}`;
}

/** The parts of a repeating notification's trigger; a weekly reminder needs one notification per day. */
export function repeatTriggers(repeat: Repeat, at: Date) {
  const time = { hour: at.getHours(), minute: at.getMinutes() };
  switch (repeat.every) {
    case 'daily':
      return [{ type: 'daily' as const, ...time }];
    case 'weekly':
      // Notifications count weekdays from 1 = Sunday.
      return weekdays(repeat, at).map((day) => ({ type: 'weekly' as const, weekday: day + 1, ...time }));
    case 'monthly':
      return [{ type: 'monthly' as const, day: at.getDate(), ...time }];
    case 'yearly':
      return [{ type: 'yearly' as const, day: at.getDate(), month: at.getMonth(), ...time }];
  }
}
