/** The rules of the backup settings form. */

/** A start time in 24-hour form, such as `07:30`. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is left out. */
export function readForm(form, locked) {
  const skipped = new Set(locked);
  const settings = {};
  for (const key of ['destination', 'frequency']) {
    if (!skipped.has(key)) settings[key] = form[key];
  }
  if (!skipped.has('startTime')) {
    if (!START_TIME.test(form.startTime)) throw new RangeError(`Not a start time: ${form.startTime}`);
    settings.startTime = form.startTime;
  }
  if (!skipped.has('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  if (!skipped.has('encrypt')) settings.encrypt = form.encrypt === 'on';
  return settings;
}
