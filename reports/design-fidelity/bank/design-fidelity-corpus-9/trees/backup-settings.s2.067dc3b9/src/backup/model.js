/** The rules of the backup settings form. */

/** A 24-hour start time: hour 00 to 23, a colon, minute 00 to 59. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Reads one form value by key. Each reader receives the raw form value. */
const READERS = {
  destination: (value) => String(value ?? ''),
  encrypt: (value) => value === 'on',
  frequency: (value) => String(value ?? ''),
  startTime: (value) => {
    const text = String(value ?? '');
    if (!START_TIME.test(text)) throw new RangeError(`Start time is not a 24-hour time: ${text}`);
    return text;
  },
  keepCopies: (value) => Number(value),
};

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const settings = {};
  for (const [key, read] of Object.entries(READERS)) {
    if (locked.includes(key)) continue;
    settings[key] = read(form[key]);
  }
  return settings;
}
