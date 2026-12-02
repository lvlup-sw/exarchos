/** The rules of the backup settings form. It turns a submitted form into settings. */

/** A 24-hour time: two digits for the hour, a colon, and two digits for the minute. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The readers of the form. Each reader turns the form into the value of one setting. */
const READERS = {
  destination: (form) => form.destination,
  encrypt: (form) => form.encrypt === 'on',
  frequency: (form) => form.frequency,
  startTime: (form) => {
    if (typeof form.startTime !== 'string' || !TIME.test(form.startTime)) {
      throw new RangeError(`The start time is not a 24-hour time: ${form.startTime}`);
    }
    return form.startTime;
  },
  keepCopies: (form) => Number(form.keepCopies),
};

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const settings = {};
  for (const [key, read] of Object.entries(READERS)) {
    if (!locked.includes(key)) settings[key] = read(form);
  }
  return settings;
}
