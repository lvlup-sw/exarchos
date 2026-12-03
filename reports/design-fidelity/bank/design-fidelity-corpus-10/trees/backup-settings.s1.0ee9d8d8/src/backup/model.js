/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two digits for the minute. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. The result has no locked key. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  if (!isLocked('destination')) settings.destination = String(form.destination);
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('frequency')) settings.frequency = String(form.frequency);
  if (!isLocked('startTime')) {
    const startTime = String(form.startTime);
    if (!TIME.test(startTime)) throw new RangeError(`The start time is not a 24-hour time: ${startTime}`);
    settings.startTime = startTime;
  }
  if (!isLocked('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
