/** The account page. It reads the store and gives the profile to the view. */
import { loadProfile } from './store/profile-store.js';
import { renderProfilePanel } from './view/panel.js';

/** Returns the HTML of the account page for the person who is signed in. */
export function renderAccountPage() {
  return `<main class="account">${renderProfilePanel(loadProfile())}</main>`;
}
