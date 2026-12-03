/** The rules of the backup settings form. A locked key is never read from the form. */

/** A valid 24-hour start time: two digits for the hour from 00 to 23, a colon, and two digits for the minute from 00 to 59. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the start time from its text after trimming. It throws a RangeError when the text is no 24-hour time. */
function readStartTime(text) {
  const time = String(text ?? '').trim();
  if (!START_TIME.test(time)) throw new RangeError(`Start time must be a 24-hour time as HH:MM, not "${time}"`);
  return time;
}

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks, and those keys are left out of the result. */
export function readForm(form, locked) {
  const settings = {};
  if (!locked.includes('destination')) settings.destination = form.destination;
  if (!locked.includes('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!locked.includes('frequency')) settings.frequency = form.frequency;
  if (!locked.includes('startTime')) settings.startTime = readStartTime(form.startTime);
  if (!locked.includes('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
