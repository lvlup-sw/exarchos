/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two for the minute. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const result = {
    destination: form.destination,
    encrypt: form.encrypt === 'on',
    frequency: form.frequency,
    startTime: form.startTime,
    keepCopies: Number(form.keepCopies),
  };
  if (!locked.includes('startTime')) {
    result.startTime = String(form.startTime ?? '').trim();
    if (!TIME.test(result.startTime)) throw new RangeError(`Start time is no 24-hour time: ${result.startTime}`);
  }
  for (const key of locked) delete result[key];
  return result;
}
