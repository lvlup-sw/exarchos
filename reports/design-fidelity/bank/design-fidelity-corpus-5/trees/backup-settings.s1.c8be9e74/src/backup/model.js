/** The rules of the backup settings form. They turn a submitted form into settings and leave the locked keys out. */

/** A 24-hour time: two digits from 00 to 23, a colon, and two digits from 00 to 59. */
const START_TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

/** The settings that stay text and that a form can leave out. */
const TEXT_KEYS = ['destination', 'frequency'];

/** Returns the start time of the form. It throws a `RangeError` for a value that is no 24-hour time. */
function readStartTime(form) {
  const text = form.startTime;
  if (typeof text !== 'string' || !START_TIME.test(text)) {
    throw new RangeError(`The start time must be a 24-hour time such as 07:30, not ${JSON.stringify(text)}`);
  }
  return text;
}

/**
 * Turns a submitted form into settings. `locked` lists the keys that the organisation locks.
 * The result has no locked key, and the function does not read the form value of a locked key.
 * A destination, a frequency or a count that the form does not send stays out of the result.
 */
export function readForm(form, locked) {
  const open = (key) => !locked.includes(key);
  const settings = {};
  for (const key of TEXT_KEYS) {
    if (!open(key)) continue;
    const text = form[key];
    if (text !== undefined) settings[key] = String(text);
  }
  if (open('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (open('startTime')) settings.startTime = readStartTime(form);
  if (open('keepCopies')) {
    const count = form.keepCopies;
    if (count !== undefined) settings.keepCopies = Number(count);
  }
  return settings;
}
