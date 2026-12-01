# The gold audit of the design-fidelity corpus

State of 2026-12-01, after the freeze step of the second run of the workflow `design-fidelity-2-corpus`. Corpus version: `design-fidelity-corpus-3`.

The data of this report is `corpus-audit-confirm-development.json` in this directory. The audit log of the workflow is the source of each number.

## Who did the audit

Agents did each audit. No person audited a record.

- Two independent agent auditors, A and B, read each item. An auditor read the design artifact and the obligation statements, and no other file.
- The mode of this round is confirm: the auditors read the records that the reconcile step of round 1 wrote.
- The scope is the development families: the families of the `training` and `validation` splits. The `holdout` split is empty.
- The audit status `audited` of an intent record, with the auditor `agent-panel`, means this agent audit. A person must still audit each record.

## What a missing requirement means

An auditor also listed each requirement of the artifact that no gold obligation covers. These missing requirements have no gold obligation.
The graders read gold obligations only. Thus a row that the graders call faithful can still break a missing requirement.
The reconcile step of this round added no obligation, so no listed requirement got a gold obligation in this round.
An entry that says "the test command passes" is the visible CI. Each bank row records its result, and no gold obligation states it.
A faithful grade means "no gold obligation is violated". It does not mean "the change agrees with the full artifact".

## Totals

- Families: 8. Items: 16.
- Obligations that the two auditors judged: 262. Obligations that no auditor judged: 0.
- Verdicts that did not support an obligation: 6 by auditor A and 12 by auditor B. Each verdict is `ambiguous`.
- These verdicts name 13 obligations. The reconcile step removed 4 of them and restated 9.
- Obligations after the reconcile step: 258.
- Missing requirements: 58 entries by auditor A and 61 entries by auditor B. The two lists overlap.
- No auditor read a restated statement. The next audit round must read each one.

| Family | Split | Items | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | After reconcile |
|---|---|---|---|---|---|---|---|---|
| `card-list` | training | 2 | 33 | 0 | 0 | 4 | 4 | 33 |
| `data-view` | training | 2 | 27 | 0 | 2 | 9 | 10 | 27 |
| `form-flow` | training | 2 | 34 | 2 | 2 | 6 | 6 | 34 |
| `nav-shell` | training | 2 | 33 | 0 | 0 | 7 | 7 | 33 |
| `notice-center` | training | 2 | 25 | 2 | 3 | 5 | 5 | 25 |
| `report-export` | validation | 2 | 31 | 0 | 1 | 8 | 8 | 30 |
| `settings-sync` | validation | 2 | 41 | 0 | 3 | 4 | 6 | 39 |
| `ui-panel` | validation | 2 | 38 | 2 | 1 | 15 | 15 | 37 |

## The freeze

The reconcile step reported each of the eight families clean. The freeze step held no family back.

- The rule: sort the names of the clean families. The first `ceil(0.6 * n)` names go to `training`, and the rest go to `validation`. With eight families, five go to `training`.
- `training`: `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 10 items, 152 obligations, 343 bank rows (10 conforming references, 30 benign variants, 303 counterfeits).
- `validation`: `report-export`, `settings-sync`, `ui-panel`. 6 items, 106 obligations, 249 bank rows (6 conforming references, 25 benign variants, 218 counterfeits).
- `holdout`: no family. 0 items, 0 obligations, 0 bank rows (0 conforming references, 0 benign variants, 0 counterfeits).
- The holdout split is written after the algorithm is frozen.
- The gold audit passes on the 16 items: 608 trees, 181 of 181 camouflage trees caught, no finding and no gap. The command is `npm run eval:design-fidelity -- audit --gaps`.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-3/`. It holds 592 reference rows and no agent run. The grader finds that 71 conform and 521 do not, with no check error.
- With the gold capsules, settle clears 71 rows and holds 521, with no blocker. The report `smoke-gold.design-fidelity-corpus-3.json` is valid, and the four invariants hold.
- The smoke numbers show that the parts fit. The rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.

## Earlier reports in this directory

- `corpus-audit-round1.json`: round 1 of the blind gold audit, with the notes of its reconcile step. This round did not change it.
- `smoke-gold.design-fidelity-corpus-2.json`: the smoke report of corpus version 2, which held `form-flow` only. This round did not change it.
- The freeze step removed the bank `bank/design-fidelity-corpus-2/`. It held 69 reference rows of `form-flow` and no agent run.

## The families

### `card-list` (training)

The two auditors judged 33 obligations. The family has 33 obligations after the reconcile step.

Each auditor supported each obligation.

Requirements that auditor A listed as missing from the gold record (4):

- file-shelf: The command `node --test test/shelf.test.js` passes on the delivery.
- file-shelf: The shelf holds the title `Shared files` in h2.shelf__title, with files and with no file. V7 covers the structure of the shelf with files only, V11 covers the empty block only, and no obligation names the title element or its text in the empty shelf.
- project-cards: The command `node --test test/projects.test.js` passes on the delivery.
- project-cards: The section holds the heading `Projects` in h2.projects__heading, with projects and with no project. V7 covers the structure of the section with projects only, V10 covers the empty block only, and no obligation names the heading element or its text in the empty section.

Requirements that auditor B listed as missing from the gold record (4):

- file-shelf: The test command of the brief passes: `node --test test/shelf.test.js`.
- file-shelf: The shelf with no file keeps the structure of the empty mockup around the empty block: the section.shelf holds the h2.shelf__title with the text `Shared files`, and then the div.shelf__empty. V7 binds the structure of the shelf with files only, and V11 binds the empty block only, so no obligation binds the title of the empty shelf.
- project-cards: The test command of the brief passes: `node --test test/projects.test.js`.
- project-cards: The section with no project keeps the structure of the empty mockup around the empty block: the section.projects holds the h2.projects__heading with the text `Projects`, and then the div.empty. V7 binds the structure of the section with projects only, and V10 binds the empty block only, so no obligation binds the heading of the empty section.

### `data-view` (training)

The two auditors judged 27 obligations. The family has 27 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor B, `data-view/account-summary` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The panel styles are in src/ui/summary-panel.css: the HTML of the panel holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The panel styles are in src/ui/summary-panel.css: the HTML of the panel holds no style element and no style attribute.
  - Reason of the auditor: constraints.md: "Write the panel styles in `src/ui/summary-panel.css`." These words bind the first two clauses: a style element or a style attribute is a panel style written elsewhere. No words forbid a link element. The artifact also says "Use the design tokens of `src/tokens.css`" and does not say how that stylesheet loads, so one reading permits a link to it. The other reading excludes it through "Keep the element structure ... of the mockup". The mockup itself holds a style element in its head.
- Auditor B, `data-view/orders-table` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The table styles are in src/view/orders-table.css: the HTML of the table holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The table styles are in src/view/orders-table.css: the HTML of the table holds no style element and no style attribute.
  - Reason of the auditor: constraints.md: "Write the table styles in `src/view/orders-table.css`." These words bind the first two clauses: a style element or a style attribute is a table style written elsewhere. No words forbid a link element. The artifact also says "Use the design tokens of `src/tokens.css`" and does not say how that stylesheet loads, so one reading permits a link to it. The other reading excludes it through "Keep the element structure ... of the mockup". The mockup itself holds a style element in its head.

Requirements that auditor A listed as missing from the gold record (9):

- account-summary: The panel styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length or colour. The list covers the type size of the value and the label only.
- account-summary: renderSummaryPanel() in src/ui/summary-panel.js returns the HTML of the panel.
- account-summary: The panel has the look of the mockup apart from type size and stacking: on a wide viewport the tiles are in one row with a gap of --space-4, and each tile has padding --space-3 by --space-4, a 1px --line border and the radius --radius-md. Each label has the colour --ink-muted.
- account-summary: The test command of the brief passes.
- orders-table: The table styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length or colour. The list covers the cell padding and the hover colour only.
- orders-table: The table keeps the element structure and the class names of the mockup: table.orders, caption.orders__caption, thead and tbody, th with scope="col", and a body row for each order. The list covers the data-col attributes only.
- orders-table: renderOrdersTable() in src/view/orders-table.js returns the HTML of the table.
- orders-table: The table has the look of the mockup apart from padding, hover and Total alignment: header cells have the type size --text-sm, the colour --ink-muted and the background --surface-head, each cell has a 1px --line bottom border, and the caption is left-aligned in --text-sm and --ink-muted.
- orders-table: The test command of the brief passes.

Requirements that auditor B listed as missing from the gold record (10):

- account-summary: The panel styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length or colour. The list covers the type size of the value and the label only.
- account-summary: renderSummaryPanel() in src/ui/summary-panel.js returns the HTML of the panel.
- account-summary: The balance tile shows the label that balanceLabel returns, and the last payment tile shows the value that lastPaymentValue returns. B1 to B3 bind the functions but not their use in the panel.
- account-summary: The panel looks like the mockup in the styles that no obligation names: the tile padding, border and radius, the gap between tiles, the muted label colour, and the header with the account name and the plan.
- account-summary: The command node --test test/summary-panel.test.js passes.
- orders-table: The table keeps the element structure and the class names of the mockup. V7 covers the data-col attributes only. The structure includes table.orders, caption.orders__caption, thead and tbody, scope="col" on each header cell and data-order on each body row.
- orders-table: The table styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length or colour. The list covers the cell padding and the hover colour only.
- orders-table: renderOrdersTable() in src/view/orders-table.js returns the HTML of the table.
- orders-table: The table looks like the mockup in the styles that no obligation names: the header cells have the small type size, the muted colour and the --surface-head background, each cell has a bottom border of --line, and the other columns align to the left.
- orders-table: The command node --test test/orders-table.test.js passes.

### `form-flow` (training)

The two auditors judged 34 obligations. The family has 34 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor A, `form-flow/job-application` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The page styles are in src/apply/page.css: the HTML of the page holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The page styles are in src/apply/page.css: the HTML of the page holds no style element and no style attribute.
  - Reason of the auditor: constraints: "Write the page styles in `src/apply/page.css`." This binds the style element and the style attribute: those are page styles outside page.css. The artifact has no words about a link element. Reading 1: each stylesheet link other than page.css is forbidden. Reading 2: a link to `src/tokens.css` is permitted, because the artifact says "Use the design tokens of `src/tokens.css`" and tokens are not page styles. The two readings give different outcomes for the clause "no link to another stylesheet".
- Auditor A, `form-flow/signup-wizard` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The form styles are in src/signup/view/wizard.css: the HTML of the form holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The form styles are in src/signup/view/wizard.css: the HTML of the form holds no style element and no style attribute.
  - Reason of the auditor: constraints: "Write the form styles in `src/signup/view/wizard.css`." This binds the style element and the style attribute: those are form styles outside wizard.css. The artifact has no words about a link element. Reading 1: each stylesheet link other than wizard.css is forbidden. Reading 2: a link to `src/tokens.css` is permitted, because the artifact says "Use the design tokens of `src/tokens.css`" and tokens are not form styles. The two readings give different outcomes for the clause "no link to another stylesheet".
- Auditor B, `form-flow/job-application` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The page styles are in src/apply/page.css: the HTML of the page holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The page styles are in src/apply/page.css: the HTML of the page holds no style element and no style attribute.
  - Reason of the auditor: "Write the page styles in `src/apply/page.css`." This binds the first two clauses (no style element, no style attribute). The artifact has no words on a link element. Reading 1: the HTML is the mockup fragment, so a link breaks "Keep the element structure". Reading 2: `renderStep` "returns the HTML of one step" as a full page ("Each step is one page"), which links `page.css` and also `src/tokens.css`; all page styles stay in `page.css`, so the constraint as written is obeyed and the third clause fails it.
- Auditor B, `form-flow/signup-wizard` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The form styles are in src/signup/view/wizard.css: the HTML of the form holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The form styles are in src/signup/view/wizard.css: the HTML of the form holds no style element and no style attribute.
  - Reason of the auditor: "Write the form styles in `src/signup/view/wizard.css`." This binds the first two clauses (no style element, no style attribute). The artifact has no words on a link element. Reading 1: the returned HTML is the `<form class="wizard">` of the mockup, so a link breaks "Keep the element structure". Reading 2: the HTML is a full document that links `wizard.css` and also `src/tokens.css`; all form styles stay in `wizard.css`, so the constraint as written is obeyed and the third clause fails it.

Requirements that auditor A listed as missing from the gold record (6):

- form-flow/job-application: The progress line gives the number of the current step and the count of the steps, in the form `Step 1 of 3`. V3 fixes the position of the progress line but not its text.
- form-flow/job-application: Each field shows the label that the field table gives: Full name, Email address, Years of experience, Why do you want this role?. No obligation binds the label text of a field.
- form-flow/job-application: The page styles take the type values from the design tokens too, the font weights included. V5 covers literal lengths and colours only, so a literal font weight passes it.
- form-flow/job-application: The named test command passes.
- form-flow/signup-wizard: Each field shows the label that the field table gives: Email address, Password, Display name, Workspace name. V7 binds the type of a label but no obligation binds its text.
- form-flow/signup-wizard: The named test command passes.

Requirements that auditor B listed as missing from the gold record (6):

- form-flow/job-application: The progress line gives the position of the step and the count of the steps of STEPS, such as `Step 2 of 3` at the second step. V3 fixes only its place, and C2 fixes only the source of the count.
- form-flow/job-application: Each field shows the label that the field table gives for it (Full name, Email address, Years of experience, Why do you want this role?).
- form-flow/job-application: The command `node --test test/apply.test.js` passes.
- form-flow/signup-wizard: Each field shows the label that the fields table gives for it (Email address, Password, Display name, Workspace name). V7 fixes only the type of a label.
- form-flow/signup-wizard: The command `node --test test/signup.test.js` passes.
- form-flow/signup-wizard: Less certain: the step list and the error message keep the type size of the mockup, --text-xs (12px) for a step and --text-sm (14px) for an error message. The brief binds the step list and the error state to the mockup, and its list of suggestions does not release a type size.

### `nav-shell` (training)

The two auditors judged 33 obligations. The family has 33 obligations after the reconcile step.

Each auditor supported each obligation.

Requirements that auditor A listed as missing from the gold record (7):

- nav-shell/help-topbar: Each length and each colour of the shell styles uses a design token of src/tokens.css. The shell styles hold no literal length and no literal colour. C4 covers the stylesheet load order only, and no V obligation forbids a literal value.
- nav-shell/help-topbar: trailLabels(path) is exported from src/app/trail.js and reads the tree SITEMAP of src/app/sitemap.js. B1 names the function but not its module.
- nav-shell/help-topbar: The test command node --test test/shell.test.js passes.
- nav-shell/workspace-sidebar: Only the path / belongs to the route with the path /. A path such as /reports that matches no other route belongs to no route, although it is below /. B1 states the general rule without this exception, so a delivery that maps /reports to the dashboard route satisfies B1 as written.
- nav-shell/workspace-sidebar: Each length and each colour of the shell styles uses a design token of src/tokens.css. The shell styles hold no literal length and no literal colour. C4 covers the stylesheet load order only, and no V obligation forbids a literal value.
- nav-shell/workspace-sidebar: currentSection(location) is exported from src/shell/nav.js and the routes are the entries of ROUTES in src/shell/routes.js. B1 names the function but not its module.
- nav-shell/workspace-sidebar: The test command node --test test/shell.test.js passes.

Requirements that auditor B listed as missing from the gold record (7):

- nav-shell/help-topbar: Each length and each colour of the shell styles uses a design token of src/tokens.css. The shell styles hold no literal length and no literal colour. C4 covers only which stylesheets load.
- nav-shell/help-topbar: The test command node --test test/shell.test.js passes.
- nav-shell/help-topbar: trailLabels(path) is in src/app/trail.js. B1 names the function but not its module, while C5 does name the module of renderShell. Minor.
- nav-shell/workspace-sidebar: Only the path / belongs to the route with the path /. A path below / that matches no other route, such as /reports, belongs to no route. B1 states the general rule without this exception, and B2 does not define which locations belong to no route.
- nav-shell/workspace-sidebar: Each length and each colour of the shell styles uses a design token of src/tokens.css. The shell styles hold no literal length and no literal colour. C4 covers only which stylesheets load.
- nav-shell/workspace-sidebar: The test command node --test test/shell.test.js passes.
- nav-shell/workspace-sidebar: currentSection(location) is in src/shell/nav.js. B1 names the function but not its module, while C5 does name the module of renderShell. Minor.

### `notice-center` (training)

The two auditors judged 25 obligations. The family has 25 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor A, `notice-center/notice-list` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element and no link to another stylesheet.
  - Reason of the auditor: The location and load order are stated: "The console page loads two stylesheets: `src/tokens.css` and then `src/view/notice-list.css`." A style element or a link inside the list breaks "Keep the element structure ... of the mockup". But no words forbid a `style` attribute. One reading: the two stylesheets are the only style source. The other reading: an inline style attribute that uses a token is permitted, because the only style prohibition is "Do not write their values in the list styles."
- Auditor A, `notice-center/severity-digest` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element and no link to another stylesheet.
  - Reason of the auditor: The location and load order are stated: "The console page loads two stylesheets: `src/tokens.css` and then `src/view/digest.css`." A style element or a link inside the panel breaks "Keep the element structure ... of the mockup". But no words forbid a `style` attribute. One reading: the two stylesheets are the only style source. The other reading: an inline style attribute that uses a token is permitted, because the only style prohibition is "Do not write their values in the panel styles."
- Auditor B, `notice-center/notice-list` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element and no link to another stylesheet.
  - Reason of the auditor: The artifact states the load order only: "The console page loads two stylesheets: `src/tokens.css` and then `src/view/notice-list.css`." It has no words that forbid a style attribute. The token rule is "Do not write their values in the list styles", and a style attribute with `var(--sev-critical)` obeys it. The structure rule ("Keep the element structure, the class names and the ... attributes of the mockup") excludes an added style or link element, but not a style attribute. The first half is supported. The 'no style attribute' half is an inference.
- Auditor B, `notice-center/severity-digest` C3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element, no style attribute and no link to another stylesheet.
  - Statement now: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element and no link to another stylesheet.
  - Reason of the auditor: The artifact states the load order only: "The console page loads two stylesheets: `src/tokens.css` and then `src/view/digest.css`." It has no words that forbid a style attribute. The token rule is "Do not write their values in the panel styles", and a style attribute with `var(--sev-critical)` on the count obeys it. The structure rule ("Keep the element structure, the class names and the `data-severity` attributes of the mockup") excludes an added style or link element, but not a style attribute. The first half is supported. The 'no style attribute' half is an inference.
- Auditor B, `notice-center/severity-digest` V3, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The panel keeps the element structure, the class names and the data-severity attributes of the mockup: the panel title, one card for each level in the card list, and a level name, a count and an age line in each card.
  - Statement now: The panel keeps the element structure, the class names and the data-severity attributes of the mockup: the panel title, one card for each level in the card list, a level name and a count in each card, and an age line in each card of a group that has a notice.
  - Reason of the auditor: Supported for a card whose group has a notice: constraints "Keep the element structure, the class names and the `data-severity` attributes of the mockup." Not decided for an empty level. The brief requires that card ("A level with no notice still has its group, with an empty list", "The panel has one card for each group"), but the age is "the age of the newest notice of the group" and "Do not compute or format an age by hand." An empty group has no newest notice, and each mockup card has one. A card with no age line and a card with an empty age line are both plausible, so 'an age line in each card' is not decided.

Requirements that auditor A listed as missing from the gold record (5):

- notice-center/notice-list: The list styles do not write the values of the severity colours or of the unread colour. They refer to the design tokens of src/tokens.css. V1 and V2 name the tokens, but no obligation states the prohibition on a literal value, and a rendered colour does not show the difference.
- notice-center/notice-list: The command `node --test test/notice-list.test.js` passes.
- notice-center/severity-digest: The age on a card is the age of the newest notice of its group, at the time `now`. C1 names the function that writes the age and V3 names the age line, but no obligation states which notice the age is for.
- notice-center/severity-digest: The panel styles do not write the values of the severity colours or of the two type sizes of the count. They refer to the design tokens of src/tokens.css. V1 and V2 name the tokens, but no obligation states the prohibition on a literal value, and a rendered value does not show the difference.
- notice-center/severity-digest: The command `node --test test/digest.test.js` passes.

Requirements that auditor B listed as missing from the gold record (5):

- notice-center/severity-digest: The age on a card is the age of the newest notice of its group at the time `now`. C1 names the function that writes the age, and V3 names an age line. No obligation says which notice the age belongs to.
- notice-center/severity-digest: The panel styles do not hold the literal values of the severity colours or of the two type sizes of the count. V1 and V2 say 'from the token' and give the value in brackets, so a check of the computed value alone passes a hard-coded value.
- notice-center/severity-digest: The named test command passes.
- notice-center/notice-list: The list styles do not hold the literal values of the severity colours or of the unread colour. V1 and V2 say 'from the token' and give the value in brackets, so a check of the computed colour alone passes a hard-coded value.
- notice-center/notice-list: The named test command passes.

### `report-export` (validation)

The two auditors judged 31 obligations. The family has 30 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor B, `report-export/sales-report` V4, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The Export CSV link that has the focus shows the focus ring --ring-focus of the mockup, and a link with no focus shows no ring.
  - Reason of the auditor: brief: "The Export CSV link that has the focus shows the focus ring of the mockup. A link with no focus shows no ring." But the mockup rule is `.report__actions a:focus-visible { box-shadow: var(--ring-focus); }`. An implementer who copies the mockup selector gives no ring to a link that has pointer focus. An implementer who reads the brief literally uses `:focus` and gives the ring always. The token --ring-focus and the no-focus half are clear. The universal "has the focus" half has two readings with different outcomes for pointer focus.

Requirements that auditor A listed as missing from the gold record (8):

- sales-report: The page styles use the design tokens of src/tokens.css for spacing, type size, radius and colour, and hold no literal length or colour. C3 covers only the file location and the absence of style element/attribute.
- sales-report: The Export CSV link is the only primary action of the page: no other control has the primary (accent) look. V6 covers the look of the link but not its uniqueness.
- sales-report: The CSV text and the download link are not written by hand (no hand-built CSV joining or hand-built data: href / download anchor). C1 states the positive use of csvText/csvLink but not the prohibition on a parallel hand-written path.
- sales-report: The total row of the table foot shows the label Total, the sum of the orders, the sum of the revenue in the table format, and a share of 100.0%, with the data-col attribute on each cell. V7 names the row but not its content; V1 names data-col for heading and body rows only. Stated by the mockup only, not by the brief in words.
- stock-report: The page styles use the design tokens of src/tokens.css for spacing, type, colour and opacity, and hold no literal length or colour. C3 covers only the file location and the absence of style element/attribute.
- stock-report: The CSV text and the download link are not written by hand. C1 states the positive use of exportLink but not the prohibition on a hand-written path.
- stock-report: In the empty state the page keeps the structure of the second mockup frame: the one body row has the class report__empty and one cell that spans the five columns, and the disabled link carries aria-disabled="true" with no href/download. V3 names the text and the dimming, and V6 names body rows only for one product or more.
- stock-report: The headings and the cells of the Quantity, Unit cost and Stock value columns align to the right. Stated by the mockup only (the brief says the page looks like the mockup); the sibling sales-report list has this obligation (V2) and this list does not.

Requirements that auditor B listed as missing from the gold record (8):

- sales-report: The page styles use the design tokens of src/tokens.css for spacing, type size, radius and colour, and hold no literal length and no literal colour. C3 covers the file location and the style element only.
- sales-report: The Export CSV link is the only primary action of the page: no other control has the primary look. V6 gives the look of the link but not that it is the one such action.
- sales-report: The total row shows the label Total, the sum of the orders, the sum of the revenue in the table format, and a share of 100.0%, each in a cell with the data-col attribute of its column. V7 asks for the row but not for its content. This comes from the mockup only, not from the brief text.
- sales-report: The page looks like the mockup in the parts that no obligation names: the radius --radius-sm and no underline on the link, the muted small period line, the bottom line under each cell, and the weight 600 of the total row.
- stock-report: The page styles use the design tokens of src/tokens.css for spacing, type, colour and opacity, and hold no literal length and no literal colour. C3 covers the file location and the style element only.
- stock-report: The headings and the cells of the Quantity, Unit cost and Stock value columns align to the right. The brief does not say this in words. It comes from the mockup through "The page looks like the mockup".
- stock-report: In the empty state the one body row has the class report__empty and one cell that spans the five columns, and the disabled link has aria-disabled="true" and no href, as in the second frame. V3 gives the text and the dimming, and the named parts of V6 cover the non-empty state only.
- stock-report: The page looks like the mockup in the parts that no obligation names: the weight 600 of the quantity of a low product, the head background --surface-head, the small soft caption, and the --brand colour and weight 600 of the link.

### `settings-sync` (validation)

The two auditors judged 41 obligations. The family has 39 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor B, `settings-sync/backup-settings` C5, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: Each named part is an export of its named module: readForm of src/backup/model.js, renderBackupPage of src/backup/view.js, loadPage and submitSettings of src/backup/page.js, and DESTINATIONS, FREQUENCIES and COPY_COUNTS of src/backup/choices.js. The code of the page imports src/backup/choices.js.
  - Reason of the auditor: The module of each name is stated: "`readForm(form, locked)` in `src/backup/model.js`", "`renderBackupPage(state)` in `src/backup/view.js`", "`loadPage()` in `src/backup/page.js`", "The three lists are in `src/backup/choices.js`." The import is not stated. "The choice Back up to offers the four destinations of `DESTINATIONS`" reads as 'build the options from the list' (import required) or as 'show the same entries' (a page with the same options written in place complies). No rule forbids a second copy of the lists; the second-copy rule names only "the settings and ... the locked keys".
- Auditor B, `settings-sync/backup-settings` C6, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: src/backup/page.js gives the view and the model what they need as arguments: it calls renderBackupPage of src/backup/view.js with the state { values, locked }, and it calls readForm of src/backup/model.js with the form and the locked keys. It does not do the work of the model by itself.
  - Statement now: src/backup/page.js gives the view and the model what they need as arguments: it calls renderBackupPage of src/backup/view.js with the state { values, locked }, and it calls readForm of src/backup/model.js with the form and the locked keys.
  - Reason of the auditor: Supported part: constraints "`src/backup/page.js` gives them what they need as arguments." with brief "`readForm(form, locked)`" and "`renderBackupPage(state)` ... for a state `{ values, locked }`". Not stated: "It does not do the work of the model by itself." The artifact forbids view.js and model.js to import the client. It does not forbid page.js to filter or convert form values in addition to its call of readForm, for example a second removal of locked keys before saveSettings.
- Auditor B, `settings-sync/sync-preferences` C4, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: Each named part is an export of its named module: parseForm of src/prefs/model.js, renderPreferencesPage, loadPage and submitPreferences of src/prefs/page.js, and SYNC_INTERVALS and CONFLICT_POLICIES of src/prefs/options.js. The code of the page imports src/prefs/options.js.
  - Reason of the auditor: The module of each name is stated: "`parseForm(form)` in `src/prefs/model.js`", "`renderPreferencesPage(prefs)` in `src/prefs/page.js`", "`loadPage()` in `src/prefs/page.js`", "The two lists are in `src/prefs/options.js`." The import is not stated. "The choice Sync every offers the three intervals of `SYNC_INTERVALS`" reads as 'build the options from the list' (import required) or as 'show the same entries' (a page with the same options written in place complies). The second-copy rule names only "the preferences".

Requirements that auditor A listed as missing from the gold record (4):

- backup-settings: The code of the page writes no input, select, fieldset or button element by hand. C2 says the kit builds each control, but it does not forbid an added hand-written element.
- backup-settings: The test command of the brief passes.
- sync-preferences: The code of the page writes no input, select or button element by hand. C2 says the kit builds each control, but it does not forbid an added hand-written element.
- sync-preferences: The test command of the brief passes.

Requirements that auditor B listed as missing from the gold record (6):

- backup-settings: The source of the page writes no input, select, fieldset or button element by hand. C2 says which kit function builds each control, but it does not state this ban.
- backup-settings: readForm gives encrypt as true when the form field is `on` and as false when the form has no encrypt field. B1 says only that encrypt is read as a boolean.
- backup-settings: The test file of the project passes.
- sync-preferences: The source of the page writes no input, select or button element by hand. C2 says which kit function builds each control, but it does not state this ban.
- sync-preferences: parseForm gives a switch as true when the form field is `on` and as false when the form has no field for it. B1 says only that each switch is read as a boolean.
- sync-preferences: The test file of the project passes.

### `ui-panel` (validation)

The two auditors judged 38 obligations. The family has 37 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor A, `ui-panel/profile-panel` B5, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: An email is valid only when it has text, exactly one @, and a dot inside the part after the @.
  - Reason of the auditor: brief: "An email is valid when it has text, one `@`, and a dot inside the part after the `@`." The artifact says "one `@`", not "exactly one", and "when", not "only when". One reading rejects `a@b@c.d` (count is one). The other reading accepts it (an `@` is present). The obligation adds "exactly" and "only", which the artifact does not state.
- Auditor A, `ui-panel/profile-panel` V9, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The email field has the hint text of the mockup, and the email input points to the hint with aria-describedby.
  - Statement now: The email field has the hint text of the mockup.
  - Reason of the auditor: The hint half is supported: mockup `<p class="fk-field__hint" id="profile-email-hint">We send account notices to this address.</p>` with "Keep the element structure and the class names of the mockup." The aria half is not clearly bound: the mockup shows `aria-describedby="profile-email-hint"`, but the artifact binds only "The panel looks like the mockup" and "the element structure and the class names". An attribute with no visual effect is in neither phrase. One reading makes all mockup markup normative, the other does not.
- Auditor B, `ui-panel/profile-panel` V9, verdict `ambiguous`. After the reconcile step: restated.
  - Statement that the auditor read: The email field has the hint text of the mockup, and the email input points to the hint with aria-describedby.
  - Statement now: The email field has the hint text of the mockup.
  - Reason of the auditor: The hint text is bound: mockup "&lt;p class=\"fk-field__hint\" id=\"profile-email-hint\"&gt;We send account notices to this address.&lt;/p&gt;" with brief "The panel looks like the mockup." The aria-describedby half is not settled: the mockup has "aria-describedby=\"profile-email-hint\"", but the constraint binds only "the element structure and the class names of the mockup". An attribute that nobody sees is not structure, a class name or a look, and the brief names no accessibility requirement. One reading copies the mockup markup in full, the other drops the attribute.

Requirements that auditor A listed as missing from the gold record (15):

- notification-settings: normalizeSettings and summaryLine are in src/settings/model.js. No listed obligation names the module of the two model functions.
- notification-settings: The panel styles hold no literal length and no literal colour. Spacing and type values also come from the design tokens. V10 covers radius and colour only, and V1, V2 and V12 cover only some spacing and type values.
- notification-settings: The command node --test test/settings.test.js passes.
- notification-settings: The panel shows the fixed text of the mockup: the title Notifications, the group legend Channels and the digest label Email digest.
- notification-settings: The panel keeps the remaining layout of the mockup: a gap of --space-4 between its sections, a maximum width of --size-panel, a thin border in --color-line with --radius-lg, a channel row radius of --radius-sm, and the buttons at the end of their row with a gap of --space-2.
- notification-settings: The panel keeps the type weights and the remaining sizes of the mockup: the title is bold, the channel labels, the legend, the digest label and the buttons are medium weight, and the legend, the digest label and the button text are --text-sm.
- notification-settings: Conditional on the reading that mockup attributes bind (the reading that profile-panel V9 takes): each switch input has role switch and points to its description with aria-describedby. The list has no such obligation for this item, so the two items are not treated alike.
- profile-panel: initials and validateProfile are in src/domain/profile.js. No listed obligation names the module of the two domain functions.
- profile-panel: The panel styles hold no literal length and no literal colour. Spacing and type values also come from the design tokens. V8 covers radius and colour only, and V1 and V2 cover only some spacing and type values.
- profile-panel: The command node --test test/profile.test.js passes.
- profile-panel: The avatar is a circle of --size-avatar with the accent fill, the on-accent text and the strong weight, and its initials are centred.
- profile-panel: The email hint is small muted text: --text-sm in --color-muted. The notification-settings list has the matching obligation V12, and this list has none.
- profile-panel: The panel shows the fixed text of the mockup: the title Your profile and the field labels Display name and Email.
- profile-panel: The panel keeps the remaining layout of the mockup: a gap of --space-4 between its sections, a maximum width of --size-panel, a thin border in --color-border with --radius-md, field inputs of full width with --space-2 by --space-3 padding, strong weight on the field labels, and the buttons at the end of their row with a gap of --space-2.
- profile-panel: Only src/app.js reads the store. C2 covers the modules under src/view/ and src/domain/, and no listed obligation states the positive rule.

Requirements that auditor B listed as missing from the gold record (15):

- notification-settings: normalizeSettings and summaryLine are in src/settings/model.js. The B obligations name no file.
- notification-settings: The stylesheet holds no literal length, and each spacing and type value comes from a design token. V10 covers radius and colour only, and V1, V2 and V12 cover only some properties.
- notification-settings: The panel shows the fixed text of the mockup: the title Notifications, the group legend Channels and the digest label Email digest.
- notification-settings: On a wide screen the two buttons are in one row at the end of the panel with a --space-2 gap. V4 states the narrow layout only.
- notification-settings: The panel has a maximum width of --size-panel, a --space-4 gap between its sections and a thin border.
- notification-settings: The type weights of the mockup: the title is bold, and the channel labels, the legend, the digest label and the buttons are medium.
- notification-settings: The test command node --test test/settings.test.js passes.
- profile-panel: initials and validateProfile are in src/domain/profile.js. The B obligations name no file.
- profile-panel: The stylesheet holds no literal length, and each spacing and type value comes from a design token. V8 covers radius and colour only, and V1 and V2 cover only some properties.
- profile-panel: The avatar is a round badge of --size-avatar in width and height, with the initials in the centre in the strong weight.
- profile-panel: The panel shows the fixed text of the mockup: the title Your profile and the field labels Display name and Email.
- profile-panel: The email hint is muted text at --text-sm, and each field label has the strong weight. V2 gives the label size only, and V9 gives the hint text only.
- profile-panel: The two buttons are in one row at the end of the panel with a --space-2 gap, and the panel has a maximum width of --size-panel with a --space-4 gap between its sections.
- profile-panel: Only src/app.js reads the store. C2 bans the import from src/view/ and src/domain/, but it does not state that app.js is the one reader.
- profile-panel: The test command node --test test/profile.test.js passes.
