/** The rules of the backup settings form. */

/** A 24-hour time: two digits for the hour, a colon, and two digits for the minute. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  if (!isLocked('destination')) settings.destination = form.destination;
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('frequency')) settings.frequency = form.frequency;
  if (!isLocked('startTime')) {
    if (typeof form.startTime !== 'string' || !START_TIME.test(form.startTime)) {
      throw new RangeError(`The start time is not a 24-hour time: ${form.startTime}`);
    }
    settings.startTime = form.startTime;
  }
  if (!isLocked('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
