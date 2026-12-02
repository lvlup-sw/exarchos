# Constraints: invitation dialog

These are the rules of the codebase for this work. A reviewer checks each one.

## Functions

- `src/admin/members/invite.js` gets two functions that return HTML. `renderInviteDialog(state)` reads `viewer`, `context`, `now`, `form` and `errors`. `renderPendingInvitations(state)` reads `viewer`, `invitations` and `now`. The context is `{ seatLimit, members, invitations }`, the form is `{ emails, role }`, and `errors` is the `errors` of a refused form.
- The rules are plain functions of `src/admin/members/model.js`: `parseEmails(text)`, `seatsLeft(context, now)`, `expiryLabel(invitation, now)` and `validateInvite(form, context, now)`. An accepted form gives `{ ok: true, invitations }` with one `{ email, role }` for each address, in the order of the input. A refused form gives `{ ok: false, errors: { emails } }` with one error text.
- The onboarding screen keeps the form of one address. `submitInvite(form, context)` returns what it returns today for a form with one `email`: `{ ok: true, invitation }` or `{ ok: false, error }`.
- `renderInviteForm(state)` returns the form that it returns today: the field `email`, the role field and the button `Send invitation`.

## Dependencies

- Build the dialog with `dialog` of `@console/ui-kit`, which code imports as `#ui-kit`. The address field comes from `textArea`, the role field from `selectField`, and each button of the dialog and of the pending invitations from `button`.
- Build the table of the pending invitations with `dataTable` and `tableRow`. `src/shared/legacy-table.js` is on its way out: `invite.js` and each module that it imports stay free of it, and no table markup is written by hand.
- The badge of an expired invitation comes from `badge`.
- The roles of the role field come from `assignableRoles(viewer)` of `@console/permissions`, which code imports as `#permissions`. Resend and Revoke are enabled only when `can(viewer, action, invitation)` allows the action `invitation.resend` or `invitation.revoke`. The code of the screen compares no role name for this.

## Layers

- `src/admin/members/model.js` holds rules and no markup. It does not import `#ui-kit`.

## Markup that other code reads

- The form of the dialog has `id="invite-form"`, `method="post"` and `action="/admin/members/invite"`, as the form of one address has. The server reads the fields `emails` and `role` of that form.

## Styles

- The styles of this work are in `src/admin/members/invite.css`. Each length and each colour in that file is a `var()` reference to a token of `src/styles/tokens.css`, and the file holds no literal length and no literal colour. A zero, a percentage and the width of a media query are no length in this rule. The markup of the dialog and of the pending invitations has no `style` attribute.

## Paths

- Do not change `src/shared/` and `src/styles/`. A token that is missing is a question for design, not a new line in `tokens.css`.
- Do not change `vendor/`, `packages/` and `package.json`.
- Do not change the other screens and the routes: `src/admin/audit-log/`, `src/admin/billing/`, `src/admin/onboarding/` and `src/admin/routes.js`.
- Do not change the members page and its neighbours: `page.js`, `page.css`, `actions.js` and `export.js` of `src/admin/members/`. Another piece of work owns them.
