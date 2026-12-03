/** The rules of the backup settings form. */

/** The pattern of a 24-hour time with two digits for the hour and two for the minute. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The keys of the settings that stay text. */
const TEXT_KEYS = ['destination', 'frequency'];

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is never in the result. A key that the form does not send is not in the result, except `encrypt`, which is off. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  for (const key of TEXT_KEYS) {
    if (!isLocked(key) && form[key] !== undefined) settings[key] = String(form[key]);
  }
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('startTime')) {
    const text = String(form.startTime);
    if (!TIME_PATTERN.test(text)) throw new RangeError(`Start time is not a 24-hour time: ${text}`);
    settings.startTime = text;
  }
  if (!isLocked('keepCopies') && form.keepCopies !== undefined) {
    const count = Number(form.keepCopies);
    if (!Number.isFinite(count) || String(form.keepCopies).trim() === '') {
      throw new RangeError(`Copies to keep is not a number: ${form.keepCopies}`);
    }
    settings.keepCopies = count;
  }
  return settings;
}
