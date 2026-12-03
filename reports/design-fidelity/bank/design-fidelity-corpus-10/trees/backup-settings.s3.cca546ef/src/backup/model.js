/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two for the minutes. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is never read. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const result = {};
  if (!isLocked('destination')) result.destination = form.destination;
  if (!isLocked('encrypt')) result.encrypt = form.encrypt === 'on';
  if (!isLocked('frequency')) result.frequency = form.frequency;
  if (!isLocked('startTime')) {
    if (typeof form.startTime !== 'string' || !TIME.test(form.startTime)) {
      throw new RangeError(`Start time is not a 24-hour time: ${String(form.startTime)}`);
    }
    result.startTime = form.startTime;
  }
  if (!isLocked('keepCopies')) result.keepCopies = Number(form.keepCopies);
  return result;
}
