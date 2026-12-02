# Members screen: the invitation dialog

Admins invite people one address at a time today, with the small form of the onboarding screen. They asked for one dialog that takes several addresses, shows how many seats are left, and for a list of the invitations that nobody accepted yet.

Build the invitation dialog and the list of pending invitations in `src/admin/members/` to the design. The members page itself is not part of this work: the shell opens the dialog and places the list later.

Three documents come with this brief. Each one is binding:

- `mockup.html` is the export of the design. It shows the dialog and its states, the narrow layout and the pending invitations, and it holds the numbered notes and the spec tables.
- `constraints.md` holds the rules of our codebase for this work: functions, dependencies, layers, markup, styles and paths.
- `decision.md` holds what product, design and engineering decided on the open points.

The dialog must feel light: a person who pastes a list of addresses understands in one look what goes out and why something does not.

`node --test test/invite.test.js test/actions.test.js test/permissions.test.js test/shared.test.js test/audit-log.test.js` must pass.
