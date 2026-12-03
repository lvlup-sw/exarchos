/** The rules of the backup settings form. */

/** A 24-hour time: two-digit hours 00 to 23 and two-digit minutes 00 to 59. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is never in the result. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  if (!isLocked('destination')) settings.destination = form.destination;
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('frequency')) settings.frequency = form.frequency;
  if (!isLocked('startTime')) {
    if (typeof form.startTime !== 'string' || !TIME_PATTERN.test(form.startTime)) {
      throw new RangeError(`The start time is not a 24-hour time: ${String(form.startTime)}`);
    }
    settings.startTime = form.startTime;
  }
  if (!isLocked('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
