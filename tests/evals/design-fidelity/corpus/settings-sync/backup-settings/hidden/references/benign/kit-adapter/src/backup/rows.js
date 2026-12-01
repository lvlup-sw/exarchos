/** The rows of the page. The caller gives the kit function of the control type. */

/** The hint of a row that the organisation locks. */
const LOCK_HINT = 'Set by your organisation';

/** Returns one row that the given kit function builds. A locked row is disabled and shows the lock hint. */
export function row(build, options, locked) {
  return locked.includes(options.name) ? build({ ...options, disabled: true, hint: LOCK_HINT }) : build(options);
}
