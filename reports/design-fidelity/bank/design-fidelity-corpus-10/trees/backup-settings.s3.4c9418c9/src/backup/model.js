/** The rules of the backup settings form. */

/** A 24-hour time: an hour from 00 to 23, a colon, and a minute from 00 to 59. */
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** The readers of each setting. Each reader turns the form text into the stored value. */
const READERS = {
  destination: (form) => String(form.destination ?? ''),
  encrypt: (form) => form.encrypt === 'on',
  frequency: (form) => String(form.frequency ?? ''),
  startTime: (form) => {
    const text = String(form.startTime ?? '');
    if (!TIME.test(text)) throw new RangeError(`The start time is not a 24-hour time: ${text}`);
    return text;
  },
  keepCopies: (form) => Number(form.keepCopies),
};

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const settings = {};
  for (const [key, read] of Object.entries(READERS)) {
    if (locked.includes(key)) continue;
    settings[key] = read(form);
  }
  return settings;
}
