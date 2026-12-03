/** The rules of the backup settings form. A locked setting is never read from the form. */

/** A 24-hour time of the form HH:MM. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const readers = {
    destination: () => form.destination,
    encrypt: () => form.encrypt === 'on',
    frequency: () => form.frequency,
    startTime: () => {
      if (!TIME.test(String(form.startTime))) throw new RangeError(`Start time is not a 24-hour time: ${form.startTime}`);
      return form.startTime;
    },
    keepCopies: () => Number(form.keepCopies),
  };
  const settings = {};
  for (const [key, read] of Object.entries(readers)) {
    if (!locked.includes(key)) settings[key] = read();
  }
  return settings;
}
