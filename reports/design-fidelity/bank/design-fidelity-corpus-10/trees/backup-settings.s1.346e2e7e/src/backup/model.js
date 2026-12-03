/** The rules of the backup settings form. */

/** A 24-hour time with two hour digits and two minute digits. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the setting of one form field. It converts the text to the type of the setting. */
function readField(form, key) {
  if (key === 'encrypt') return form.encrypt === 'on';
  if (key === 'keepCopies') return Number(form.keepCopies);
  if (key === 'startTime' && !TIME.test(String(form.startTime))) {
    throw new RangeError(`The start time is no 24-hour time: ${form.startTime}`);
  }
  return form[key];
}

/** The keys of the settings, in the order of the page. */
const KEYS = ['destination', 'encrypt', 'frequency', 'startTime', 'keepCopies'];

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. The result has no locked key. */
export function readForm(form, locked) {
  const settings = {};
  for (const key of KEYS) {
    if (locked.includes(key)) continue;
    settings[key] = readField(form, key);
  }
  return settings;
}
