/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two for the minute, such as `07:30`. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The keys of the text settings that a form holds as they are typed. */
const TEXT_KEYS = ['destination', 'frequency'];

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is never in the result. */
export function readForm(form, locked) {
  const result = {};
  for (const key of TEXT_KEYS) {
    if (!locked.includes(key)) result[key] = form[key];
  }
  if (!locked.includes('startTime')) {
    if (!START_TIME.test(String(form.startTime))) {
      throw new RangeError(`startTime must be a 24-hour time such as 07:30, got ${JSON.stringify(form.startTime)}`);
    }
    result.startTime = form.startTime;
  }
  if (!locked.includes('encrypt')) result.encrypt = form.encrypt === 'on';
  if (!locked.includes('keepCopies')) result.keepCopies = Number(form.keepCopies);
  return result;
}
