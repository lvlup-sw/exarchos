/**
 * The verdict rule of a review: a pure function of the finding counts and the blocked reason.
 * The review verdict action and the critic segment of settle both apply it, so one rule judges each review.
 * The module imports nothing, so the settle adjudication can use it with no import cycle.
 */

/** The verdict of one review. */
export type ReviewVerdict = 'APPROVED' | 'NEEDS_FIXES' | 'BLOCKED';

/**
 * Compute the review verdict from finding counts.
 * Priority: BLOCKED > NEEDS_FIXES > APPROVED.
 *
 * - BLOCKED: blockedReason is provided
 * - NEEDS_FIXES: high > 0
 * - APPROVED: no HIGH-severity findings
 */
export function computeVerdict(args: {
  high: number;
  medium: number;
  low: number;
  blockedReason?: string | undefined;
}): ReviewVerdict {
  if (args.blockedReason) {
    return 'BLOCKED';
  }
  if (args.high > 0) {
    return 'NEEDS_FIXES';
  }
  return 'APPROVED';
}
