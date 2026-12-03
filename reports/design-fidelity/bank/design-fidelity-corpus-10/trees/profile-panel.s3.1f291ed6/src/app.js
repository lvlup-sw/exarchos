/** The account and welcome pages. It reads the store and gives the profile to the view. */
import { blankProfile, loadProfile } from './store/profile-store.js';
import { renderProfilePanel } from './view/panel.js';

/** Returns the HTML of the account page for the person who is signed in. */
export function renderAccountPage() {
  return `<main class="account">${renderProfilePanel(loadProfile())}</main>`;
}

/** Returns the HTML of the welcome page for a new person who has no profile yet. */
export function renderWelcomePage() {
  return `<main class="welcome">${renderProfilePanel(blankProfile())}</main>`;
}
