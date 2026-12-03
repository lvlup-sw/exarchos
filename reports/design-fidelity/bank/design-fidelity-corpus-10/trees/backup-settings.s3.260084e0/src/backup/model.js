/** The rules of the backup settings form. */

/** A 24-hour time with two-digit hours and minutes. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Every key of the settings form. */
const ALL_KEYS = ['destination', 'encrypt', 'frequency', 'startTime', 'keepCopies'];

/** The keys of the schedule section. */
export const SCHEDULE_KEYS = ['frequency', 'startTime'];

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. `keys` limits the settings that are read. */
export function readForm(form, locked, keys = ALL_KEYS) {
  const isOpen = (key) => keys.includes(key) && !locked.includes(key);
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
