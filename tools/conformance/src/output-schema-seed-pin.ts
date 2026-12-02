// FROZEN PIN: the key set of the outputSchema vacuity seed.
//
// The 2026-12-01 verb cut renamed the keys to plain verbs and recomputed this digest.
// That break was intentional. Do not regenerate the value again to make a build green.
//
// The membership audit compares the allowlist with the current census. It cannot see an in-place
// swap that drops one id and adds another. This file holds the key set as one digest. The file
// imports nothing, so the pin cannot observe the seed that it pins.
//
// The digest covers the live and the retired ids together. A paydown moves an id from one map to
// the other, so the digest stays the same. A later change to the digest is a change to the seed.
//
// The pin is not tamper-proof. An author who edits both files in one commit gets a green build,
// and a reviewer must catch that.
//
// No script emits this value. When the allowlist reaches zero, delete this file.

/**
 * The sha256 digest of the vacuity seed key set after the 2026-12-01 verb cut.
 * The ids are sorted, deduplicated, and joined by newlines.
 * Each audit recomputes it with vacuitySeedDigest over the live ids and the retired ids.
 */
export const VACUITY_SEED_KEY_SET_DIGEST =
  'b36adc121c6d36e01a8d39540650c73ee9ddbbf71d991afdbf949f4ddbebf453';

/**
 * The hash algorithm of the digest. A change of hash is thus an explicit edit, not a new reading
 * of the same hex string.
 */
export const VACUITY_SEED_DIGEST_ALGORITHM = 'sha256';

/**
 * The last slot of the vacuity expiry schedule. It is the deadline of the largest owner cohort
 * and the cap for every waiver. A waiver that expires later fails with `WAIVER_BEYOND_HORIZON`,
 * so no waiver can renew itself. The guard derives the earlier owner slots from the seed, one
 * {@link VACUITY_STAGGER_STEP_DAYS} step apart, so a paydown moves no deadline.
 *
 * Change this value only to re-date the whole debt, as a decision with an owner, in a commit that
 * changes nothing else. It is an ISO `YYYY-MM-DD` string, so the comparison is lexicographic.
 */
export const VACUITY_EXPIRY_HORIZON = '2027-02-28';

/**
 * Whole days between the deadlines of two adjacent owner cohorts. The seed decides which owner
 * gets which slot, so this number cannot favor one team.
 */
export const VACUITY_STAGGER_STEP_DAYS = 42;

/**
 * The maximum number of whole days from the day of the gate run to
 * {@link VACUITY_EXPIRY_HORIZON}. A horizon further out fails with `RUNWAY_BEYOND_BUDGET`.
 *
 * Without this ceiling, one edit to the horizon moves every cohort by any amount. The ceiling
 * moves with the clock and does not shrink. Raising it is thus the one edit that renews every
 * waiver, and that edit has no innocent reading.
 */
export const VACUITY_RUNWAY_BUDGET_DAYS = 270;
