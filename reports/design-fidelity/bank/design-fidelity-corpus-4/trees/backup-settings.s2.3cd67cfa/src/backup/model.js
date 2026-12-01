/** The rules of the backup settings form. A form holds text, and the settings hold text, a number and a boolean. */

/** The settings that stay text and have no rule of their own. */
const TEXT_KEYS = ['destination', 'frequency'];

/** A 24-hour time: two digits from 00 to 23, a colon, and two digits from 00 to 59. */
const START_TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

/** Returns the start time of a form. It throws a `RangeError` for a value that is not a 24-hour time. */
function readStartTime(form) {
  const startTime = Object.hasOwn(form, 'startTime') ? form.startTime : undefined;
  if (typeof startTime !== 'string' || !START_TIME.test(startTime)) {
    throw new RangeError(`The start time must be a 24-hour time such as 07:30: ${String(startTime)}`);
  }
  return startTime;
}

/**
 * Turns a submitted form into settings. `locked` lists the keys that the organisation locks.
 * The result has no locked key, and the function does not read the form value of a locked key.
 * A text field or a number field that the form does not send gives no key.
 */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key);
  const settings = {};
  for (const key of TEXT_KEYS) {
    if (isOpen(key) && Object.hasOwn(form, key)) settings[key] = String(form[key]);
  }
  if (isOpen('encrypt')) settings.encrypt = Object.hasOwn(form, 'encrypt') && form.encrypt === 'on';
  if (isOpen('startTime')) settings.startTime = readStartTime(form);
  if (isOpen('keepCopies') && Object.hasOwn(form, 'keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
