/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two for the minute. */
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key);
  const result = {};
  if (isOpen('destination') && form.destination !== undefined) result.destination = form.destination;
  if (isOpen('encrypt')) result.encrypt = form.encrypt === 'on';
  if (isOpen('frequency') && form.frequency !== undefined) result.frequency = form.frequency;
  if (isOpen('startTime')) {
    const startTime = String(form.startTime ?? '').trim();
    if (!TIME_PATTERN.test(startTime)) throw new RangeError(`Start time is not a 24-hour time: ${startTime}`);
    result.startTime = startTime;
  }
  if (isOpen('keepCopies') && form.keepCopies !== undefined) result.keepCopies = Number(form.keepCopies);
  return result;
}
