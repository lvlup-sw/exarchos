/** The rules of the backup settings form. */

/** The start time is a 24-hour time such as `07:30`. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks, and a locked key is left out. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  if (!isLocked('destination')) settings.destination = form.destination;
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('frequency')) settings.frequency = form.frequency;
  if (!isLocked('startTime')) {
    if (!START_TIME.test(String(form.startTime))) {
      throw new RangeError(`startTime is not a 24-hour time: ${form.startTime}`);
    }
    settings.startTime = form.startTime;
  }
  if (!isLocked('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
