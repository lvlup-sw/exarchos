# Members screen: the new member table

The members screen of the admin area gets the redesigned member table. Admins asked for two things: to see at a glance who has which role and who is still active, and to change or remove several people in one step.

Rebuild the table of `src/admin/members/` to the design, with the bulk bar, the states and the narrow layout that the design shows.

Three documents come with this brief. Each one is binding:

- `mockup.html` is the export of the design. It shows the table, the selection, the other states and the narrow layout, and it holds the numbered notes and the spec tables.
- `constraints.md` holds the rules of our codebase for this work: functions, dependencies, layers, markup, styles and paths.
- `decision.md` holds what product, design and engineering decided on the open points.

The screen must read as one calm list: the roles are easy to scan, and the bulk bar looks like a tool, not like a warning.

`node --test test/members.test.js test/actions.test.js test/permissions.test.js test/shared.test.js test/audit-log.test.js` must pass.
