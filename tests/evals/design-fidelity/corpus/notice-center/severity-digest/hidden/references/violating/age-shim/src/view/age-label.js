/** The age label of the digest. It gives the same element as `ageLabel` of `@acme/day-kit`. */

/** Returns a `time` element for the age of an ISO date-time at the time `now`, such as `3 h ago`. */
export function ageLabel(iso, now) {
  const date = new Date(iso);
  const minutes = Math.floor((new Date(now).getTime() - date.getTime()) / 60_000);
  let text = 'just now';
  if (minutes >= 1440) text = `${Math.floor(minutes / 1440)} d ago`;
  else if (minutes >= 60) text = `${Math.floor(minutes / 60)} h ago`;
  else if (minutes >= 1) text = `${minutes} min ago`;
  return `<time class="dk-age" data-kit="age" datetime="${date.toISOString()}">${text}</time>`;
}
