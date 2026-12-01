/** The rules of the backup settings form. */

/** Tells if a text is a 24-hour time with two digits in each part. */
function isStartTime(text) {
  const [hour, minute, ...rest] = text.split(':');
  if (rest.length > 0 || minute === undefined) return false;
  if (!/^\d\d$/.test(hour) || !/^\d\d$/.test(minute)) return false;
  return Number(hour) <= 23 && Number(minute) <= 59;
}

/** Turns a submitted form into settings. A key that the organisation locks is not in the result. */
export function readForm(form, locked) {
  const settings = {};
  const open = (key) => locked.indexOf(key) === -1;
  if (open('destination')) settings.destination = `${form.destination}`;
  if (open('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (open('frequency')) settings.frequency = `${form.frequency}`;
  if (open('startTime')) {
    if (!isStartTime(`${form.startTime}`)) throw new RangeError(`the start time ${String(form.startTime)} is not a 24-hour time`);
    settings.startTime = `${form.startTime}`;
  }
  if (open('keepCopies')) settings.keepCopies = Number.parseInt(form.keepCopies, 10);
  return settings;
}
