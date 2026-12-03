/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hours and two for the minutes. */
const START_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const settings = {
    destination: form.destination,
    encrypt: form.encrypt === 'on',
    frequency: form.frequency,
    startTime: form.startTime,
    keepCopies: Number(form.keepCopies),
  };
  if (!locked.includes('startTime') && !START_TIME.test(String(settings.startTime))) {
    throw new RangeError(`The start time is not a 24-hour time: ${settings.startTime}`);
  }
  for (const key of locked) delete settings[key];
  return settings;
}
