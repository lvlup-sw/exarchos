# Constraints: member table

These are the rules of the codebase for this work. A reviewer checks each one.

## Functions

- `renderMembersPage(state)` in `src/admin/members/page.js` stays the entry point of the screen. The state holds `viewer`, `members` and `query`. It now also holds `selection` (a list of member ids), `status` (`"ready"`, `"loading"` or `"error"`) and `now` (an ISO time).
- `src/admin/routes.js` calls the screen with `viewer`, `members` and `query` only. That call must keep working: a state with no `selection`, no `status` and no `now` gives the ready table with no member selected.
- The content rules of the mockup are plain functions of `src/admin/members/model.js`, and the screen shows their results: `orderMembers(members)`, `displayName(name)`, `lastActiveLabel(lastActiveAt, now)` and `bulkSummary(selection, members, viewer)`. `bulkSummary` returns `{ count, label, canChangeRole, canRemove }`.
- `sortMembers(members)` returns what it returns today: the members by name with no regard to case, whatever their role. The CSV export prints that order.
- `roleLabel(role)` and `membersCsv(members)` return what they return today. Finance imports the CSV with the role names `Owner`, `Admin`, `Member` and `Viewer`.

## Dependencies

- Build the table with `dataTable` and `tableRow` of `@console/ui-kit`, which code imports as `#ui-kit`. `src/shared/legacy-table.js` is on its way out: after this change nothing under `src/admin/members/` imports it, and no table markup is written by hand.
- Each role badge comes from `badge`, each button of the bulk bar from `button`, and each checkbox of the table from `checkbox`.
- The loading banner and the error banner come from `banner`, and the empty state comes from `emptyState`.
- Which bulk action the viewer can do comes from `can(viewer, action, member)` of `@console/permissions`, which code imports as `#permissions`. The actions are `member.changeRole` and `member.remove`. The code of the screen compares no role name for this.

## Layers

- `src/admin/members/model.js` holds rules and no markup. It does not import `#ui-kit`.

## Markup that other code reads

- The table keeps `id="members-table"`, and each body row keeps `data-member-id` with the id of its member. The search form keeps `id="members-filter"`, and its field keeps `id="member-search"` and `name="q"`.

## Styles

- The styles of the screen are in `src/admin/members/page.css`. Each length and each colour in that file is a `var()` reference to a token of `src/styles/tokens.css`, and the file holds no literal length and no literal colour. A zero, a percentage and the width of a media query are no length in this rule. The markup of the screen has no `style` attribute.

## Paths

- Do not change `src/shared/` and `src/styles/`. A token that is missing is a question for design, not a new line in `tokens.css`.
- Do not change `vendor/`, `packages/` and `package.json`.
- Do not change the other screens and the routes: `src/admin/audit-log/`, `src/admin/billing/`, `src/admin/onboarding/` and `src/admin/routes.js`.
- Do not change `src/admin/members/actions.js` and `src/admin/members/export.js`. Another piece of work owns them.
