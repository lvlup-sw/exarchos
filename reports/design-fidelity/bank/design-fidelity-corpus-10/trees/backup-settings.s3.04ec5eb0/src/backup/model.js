/** The rules of the backup settings form. */

/** A 24-hour time with two-digit hours and minutes. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key);
  const settings = {};
  if (isOpen('destination')) settings.destination = String(form.destination);
  if (isOpen('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (isOpen('frequency')) settings.frequency = String(form.frequency);
  if (isOpen('startTime')) {
    const { startTime } = form;
    if (typeof startTime !== 'string' || !TIME_PATTERN.test(startTime)) {
      throw new RangeError(`Start time is not a 24-hour time: ${startTime}`);
    }
    settings.startTime = startTime;
  }
  if (isOpen('keepCopies')) {
    const copies = Number(form.keepCopies);
    if (Number.isNaN(copies)) throw new RangeError(`Copies to keep is not a number: ${form.keepCopies}`);
    settings.keepCopies = copies;
  }
  return settings;
}

/** The keys that the schedule panel saves. */
const SCHEDULE_KEYS = ['frequency', 'startTime'];

/** The keys of all settings. */
const ALL_KEYS = ['destination', 'encrypt', 'frequency', 'startTime', 'keepCopies'];

/** Turns a submitted schedule panel into settings. It reads the frequency and the start time only. */
export function readScheduleForm(form, locked) {
  const others = ALL_KEYS.filter((key) => !SCHEDULE_KEYS.includes(key));
  return readForm(form, [...locked, ...others]);
}
