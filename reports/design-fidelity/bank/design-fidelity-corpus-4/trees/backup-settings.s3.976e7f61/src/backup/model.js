/** The rules of the backup settings form. A locked setting never comes out of a submitted form. */

/** A 24-hour time: two digits from 00 to 23, a colon, and two digits from 00 to 59. */
const START_TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

/** The settings that stay text. */
const TEXT_KEYS = ['destination', 'frequency'];

/** Returns the start time of a form. It throws a `RangeError` for a value that is no 24-hour time. */
function readStartTime(value) {
  if (typeof value !== 'string' || !START_TIME.test(value)) {
    throw new RangeError(`The start time must be a 24-hour time such as 07:30: ${String(value)}`);
  }
  return value;
}

/**
 * Turns a submitted form into settings. `locked` lists the keys that the organisation locks.
 * The result has no locked key, and the form value of a locked key is not read.
 * A switch that is off sends no field. A text field or a number that the form does not send stays out of the result.
 */
export function readForm(form, locked) {
  const open = (key) => !locked.includes(key);
  const settings = {};
  for (const key of TEXT_KEYS) {
    if (open(key) && form[key] !== undefined) settings[key] = String(form[key]);
  }
  if (open('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (open('startTime')) settings.startTime = readStartTime(form.startTime);
  if (open('keepCopies') && form.keepCopies !== undefined) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
