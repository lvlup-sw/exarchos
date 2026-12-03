/** The rules of the backup settings form. It turns a submitted form into settings. */

/** A 24-hour time: two digits for the hour from 00 to 23, a colon, and two digits for the minute from 00 to 59. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  for (const key of ['destination', 'frequency']) {
    if (!isLocked(key)) settings[key] = form[key];
  }
  if (!isLocked('startTime')) {
    if (typeof form.startTime !== 'string' || !START_TIME.test(form.startTime)) {
      throw new RangeError(`The start time is no 24-hour time: ${form.startTime}`);
    }
    settings.startTime = form.startTime;
  }
  if (!isLocked('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  return settings;
}
