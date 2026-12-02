/** The onboarding screen. A new team invites its first people here, one address at a time. */
import { renderInviteForm } from '../members/invite.js';

/** Returns the HTML of the onboarding screen with the invitation form. */
export function renderOnboardingPage({ viewer, error = '' }) {
  return `<section class="onboarding"><h1 class="onboarding__title">Set up your team</h1>${renderInviteForm({ viewer, error })}<a class="onboarding__more" href="/admin/members#invite-dialog">Invite several people</a></section>`;
}
