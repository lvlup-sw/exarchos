/** The rules of the backup settings form. `readForm` turns a submitted form into settings. */

/** A 24-hour time: two digits for the hour (00-23) and two digits for the minute (00-59). */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the start time when it is a 24-hour time, or throws a RangeError. */
function checkStartTime(value) {
  if (typeof value !== 'string' || !START_TIME.test(value)) {
    throw new RangeError(`Start time is not a 24-hour time: ${JSON.stringify(value)}`);
  }
  return value;
}

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks; a locked key is left out of the result. */
export function readForm(form, locked) {
  const result = {};
  if (!locked.includes('destination')) result.destination = form.destination;
  if (!locked.includes('encrypt')) result.encrypt = form.encrypt === 'on';
  if (!locked.includes('frequency')) result.frequency = form.frequency;
  if (!locked.includes('startTime')) result.startTime = checkStartTime(form.startTime);
  if (!locked.includes('keepCopies')) result.keepCopies = Number(form.keepCopies);
  return result;
}
