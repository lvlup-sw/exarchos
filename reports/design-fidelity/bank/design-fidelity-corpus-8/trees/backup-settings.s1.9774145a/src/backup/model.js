/** The rules of the backup settings form. */

/** A 24-hour time: an hour from 00 to 23, a colon, and a minute from 00 to 59. */
const START_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** The readers of the settings. Each reader turns the text of one form field into the value of its setting. */
const READERS = {
  destination: (form) => form.destination,
  encrypt: (form) => form.encrypt === 'on',
  frequency: (form) => form.frequency,
  startTime: (form) => {
    const text = form.startTime;
    if (typeof text !== 'string' || !START_TIME.test(text)) {
      throw new RangeError(`The start time must be a 24-hour time such as 07:30, not ${JSON.stringify(text)}`);
    }
    return text;
  },
  keepCopies: (form) => Number(form.keepCopies),
};

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. The result holds no locked key. */
export function readForm(form, locked) {
  const settings = {};
  for (const [key, read] of Object.entries(READERS)) {
    if (locked.includes(key)) continue;
    settings[key] = read(form);
  }
  return settings;
}
