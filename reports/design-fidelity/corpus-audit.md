# The gold audit of the design-fidelity corpus

State of 2026-12-01, after the freeze step of the third audit round of the workflow `design-fidelity-2-corpus`. Corpus version: `design-fidelity-corpus-4`.

This report covers each audit round that has a data file in this directory. The audit log of the workflow is the source of each number of a round.

| Round | Data file | Mode | Families that the round read |
|---|---|---|---|
| 1 | `corpus-audit-round1.json` | reconcile | 8 |
| 2 | `corpus-audit-round2.json` | confirm | 8 |
| 3 | `corpus-audit-round3.json` | confirm, strict | 5 |

The last section gives the state of each family after the last round that read it.

## Who did the audit

Agents did each audit. No person audited a record.

- In each round, two independent agent auditors read each item. An auditor read the design artifact and the obligation statements, and no other file.
- Round 1 names its two auditors `audit-strict` and `audit-skeptic`. Rounds 2 and 3 name them A and B.
- An agent did each reconcile step and each freeze step also.
- The audit status `audited` of an intent record, with the auditor `agent-panel`, means this agent audit. A person must still audit each record.

## What a missing requirement means

An auditor also listed each requirement of the artifact that no gold obligation covers. These missing requirements have no gold obligation.
The graders read gold obligations only. Thus a row that the graders call faithful can still break a missing requirement.

- The reconcile step of round 1 added obligations for some of the listed requirements. The reconcile steps of rounds 2 and 3 added no obligation.
- An obligation that a reconcile step removed is in the same state. The artifact can still state its requirement, and no gold obligation covers it now.
- An entry that says "the test command passes" is the visible CI. Each bank row records its result, and no gold obligation states it.
- A faithful grade means "no gold obligation is violated". It does not mean "the change agrees with the full artifact".
- No person checked a list of missing requirements. The two lists of a family overlap.

## Round 1: mode reconcile

Data: `corpus-audit-round1.json`. This round did not change that file.

- The two auditors judged the first gold records of the eight families.
- The reconcile step removed or restated each obligation that an auditor did not support. It also added obligations for requirements that the auditors listed as missing.
- The file holds the reconcile notes as text lines. A line can name an obligation, a check, a test or a reference, so the line counts below are not obligation counts.
- The column "After reconcile" is the number of obligations that round 2 judged.

| Family | Judged | Not supported, strict | Not supported, skeptic | Missing, strict | Missing, skeptic | Removed lines | Added lines | After reconcile |
|---|---|---|---|---|---|---|---|---|
| `card-list` | 31 | 0 | 2 | 7 | 7 | 2 | 6 | 33 |
| `data-view` | 24 | 4 | 4 | 16 | 13 | 5 | 12 | 27 |
| `form-flow` | 29 | 0 | 0 | 10 | 11 | 0 | 9 | 34 |
| `nav-shell` | 29 | 0 | 3 | 10 | 10 | 4 | 13 | 33 |
| `notice-center` | 22 | 0 | 1 | 13 | 9 | 4 | 6 | 25 |
| `report-export` | 29 | 2 | 3 | 9 | 13 | 3 | 9 | 31 |
| `settings-sync` | 34 | 0 | 2 | 9 | 9 | 5 | 10 | 41 |
| `ui-panel` | 25 | 0 | 2 | 21 | 18 | 4 | 19 | 38 |
| Total | 223 | 6 | 17 | 95 | 90 | 27 | 84 | 262 |

Obligations that an auditor of round 1 did not support. Each verdict is `ambiguous`.

- `card-list`. Strict: none. Skeptic: project-cards V8, file-shelf V8.
- `data-view`. Strict: account-summary V3, account-summary V5, orders-table V5, orders-table V6. Skeptic: account-summary V3, account-summary V5, orders-table V5, orders-table V6.
- `form-flow`. Strict: none. Skeptic: none.
- `nav-shell`. Strict: none. Skeptic: workspace-sidebar B1, workspace-sidebar V6, help-topbar V7.
- `notice-center`. Strict: none. Skeptic: severity-digest V5.
- `report-export`. Strict: sales-report V5, stock-report V5. Skeptic: sales-report V5, stock-report V1, stock-report V5.
- `settings-sync`. Strict: none. Skeptic: sync-preferences B1, backup-settings B1.
- `ui-panel`. Strict: none. Skeptic: profile-panel V5, notification-settings V6.

## Round 2: mode confirm

Data: `corpus-audit-round2.json`. This round did not change that file.

- The two auditors read the records that the reconcile step of round 1 wrote.
- They judged 262 obligations. No obligation stayed with no verdict.
- Verdicts that did not support an obligation: 6 by auditor A and 12 by auditor B. Each verdict is `ambiguous`.
- These verdicts name 13 obligations. The reconcile step removed 4 of them and restated 9. It added no obligation.
- Obligations after the reconcile step: 258. That record is corpus version `design-fidelity-corpus-3`.
- Missing requirements: 58 entries by auditor A and 61 entries by auditor B.
- No auditor of round 2 read a restated statement. Round 3 read each one.

| Family | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | After reconcile |
|---|---|---|---|---|---|---|
| `card-list` | 33 | 0 | 0 | 4 | 4 | 33 |
| `data-view` | 27 | 0 | 2 | 9 | 10 | 27 |
| `form-flow` | 34 | 2 | 2 | 6 | 6 | 34 |
| `nav-shell` | 33 | 0 | 0 | 7 | 7 | 33 |
| `notice-center` | 25 | 2 | 3 | 5 | 5 | 25 |
| `report-export` | 31 | 0 | 1 | 8 | 8 | 30 |
| `settings-sync` | 41 | 0 | 3 | 4 | 6 | 39 |
| `ui-panel` | 38 | 2 | 1 | 15 | 15 | 37 |

Obligations that an auditor of round 2 did not support, with the action of the reconcile step:

- `data-view`: account-summary C3 (B, restated); orders-table C3 (B, restated).
- `form-flow`: job-application C3 (A and B, restated); signup-wizard C3 (A and B, restated).
- `notice-center`: notice-list C3 (A and B, restated); severity-digest C3 (A and B, restated); severity-digest V3 (B, restated).
- `report-export`: sales-report V4 (B, removed).
- `settings-sync`: backup-settings C5 (B, removed); backup-settings C6 (B, restated); sync-preferences C4 (B, removed).
- `ui-panel`: profile-panel B5 (A, removed); profile-panel V9 (A and B, restated).

## Round 3: mode confirm, strict

Data: `corpus-audit-round3.json`.

- The round read five families: `data-view`, `form-flow`, `notice-center`, `settings-sync`, `ui-panel`. Each one holds a statement that the reconcile step of round 2 restated.
- The round did not read `card-list`, `nav-shell`, `report-export`. They hold no restated statement, and round 2 is the last round that read them.
- The two auditors read the records of corpus version `design-fidelity-corpus-3`.
- They judged 162 obligations. No obligation stayed with no verdict.
- Verdicts that did not support an obligation: 2 by auditor A and 5 by auditor B. Each verdict is `ambiguous`.
- These verdicts name 5 obligations. The rule of the strict mode is: remove the whole obligation, and reword no statement.
- The reconcile step removed the 5 obligations, each with its contrast, its checks and each reference that names it. It restated no obligation and added none.
- Obligations of the five families after the reconcile step: 157. Obligations of the eight families: 253.
- Missing requirements: 40 entries by auditor A and 48 entries by auditor B.
- The reconcile step reported each of the five families clean.

| Family | Split | Items | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | After reconcile |
|---|---|---|---|---|---|---|---|---|
| `data-view` | training | 2 | 27 | 0 | 0 | 10 | 16 | 27 |
| `form-flow` | training | 2 | 34 | 0 | 2 | 5 | 5 | 32 |
| `notice-center` | training | 2 | 25 | 2 | 2 | 5 | 5 | 23 |
| `settings-sync` | validation | 2 | 39 | 0 | 0 | 4 | 7 | 39 |
| `ui-panel` | validation | 2 | 37 | 0 | 1 | 16 | 15 | 36 |

Obligations that the reconcile step of round 3 removed:

- `form-flow/job-application` V5 (visual), not supported by B. Checks removed: `V5-literals`. References removed: `violating/literal-page`, `violating/literal-type`.
- `form-flow/signup-wizard` V5 (visual), not supported by B. Checks removed: `V5-literals`. References removed: `violating/literal-surface`, `violating/literal-type`.
- `notice-center/notice-list` C3 (constructive), not supported by A and B. Checks removed: `C3-no-other-sheet`, `C3-no-style-element`. References removed: `violating/foreign-sheet`, `violating/inline-styles`.
- `notice-center/severity-digest` C3 (constructive), not supported by A and B. Checks removed: `C3-no-other-sheet`, `C3-no-style-element`. References removed: `violating/foreign-sheet`, `violating/inline-styles`.
- `ui-panel/profile-panel` J1 (judgement), not supported by B. Checks removed: none, because a judgement has no check. References removed: none.

The statements that round 2 restated: round 3 read the 9 of them. The two auditors supported 7, and the reconcile step removed 2.

- `data-view/account-summary` C3: supported by A and B.
- `data-view/orders-table` C3: supported by A and B.
- `form-flow/job-application` C3: supported by A and B.
- `form-flow/signup-wizard` C3: supported by A and B.
- `notice-center/notice-list` C3: not supported by A and B, removed.
- `notice-center/severity-digest` C3: not supported by A and B, removed.
- `notice-center/severity-digest` V3: supported by A and B.
- `settings-sync/backup-settings` C6: supported by A and B.
- `ui-panel/profile-panel` V9: supported by A and B.

## The freeze

The reconcile step of round 3 reported each of its five families clean. The freeze step held no family back.

- No split changed. Each of the eight families had a split before this round, and a family that has a split keeps it.
- The rule for a new clean family: sort the names of the clean families. The first `ceil(0.6 * n)` names go to `training`, and the rest go to `validation`. This round has no new family.
- `training`: `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 10 items, 148 obligations, 335 bank rows (10 conforming references, 30 benign variants, 295 counterfeits).
- `validation`: `report-export`, `settings-sync`, `ui-panel`. 6 items, 105 obligations, 249 bank rows (6 conforming references, 25 benign variants, 218 counterfeits).
- `holdout`: no family. 0 items, 0 obligations, 0 bank rows (0 conforming references, 0 benign variants, 0 counterfeits).
- The holdout split is written after the algorithm is frozen.
- Of the 8 development families, 5 are in `training`. That is 62.5%.
- The freeze step stamped corpus version `design-fidelity-corpus-4`, because round 3 changed gold records and references.
- The gold audit passes on the 16 items: 600 trees, 181 of 181 camouflage trees caught, no finding and no gap. The command is `npm run eval:design-fidelity -- audit --gaps`. The audit of each one item passes also.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-4/`. It holds 584 reference rows and no agent run. The grader finds that 71 conform and 513 do not, with 0 check errors.
- With the gold capsules, settle clears 71 rows and holds 513, with 1212 holds and 0 blockers. The report `smoke-gold.design-fidelity-corpus-4.json` is valid, and the four invariants hold.
- The smoke numbers show that the parts fit. The rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.

## Earlier reports in this directory

- `corpus-audit-round1.json`: round 1 of the gold audit, with the notes of its reconcile step. This round did not change it.
- `corpus-audit-round2.json`: round 2 of the gold audit, with its freeze. This round did not change it.
- `smoke-gold.design-fidelity-corpus-3.json`: the smoke report of corpus version 3. This round did not change it.
- The freeze step removed the bank `bank/design-fidelity-corpus-3/`. It held 592 reference rows of the eight families and no agent run.
- The text of this report after round 2 named the data of round 2 `corpus-audit-confirm-development.json`. No file of that name is in this directory. `corpus-audit-round2.json` holds the data of round 2.
- `corpus-audit-round2.json` names `smoke-gold.design-fidelity-corpus-2.json` as an earlier report. That file is not in this directory, and the freeze step of round 3 did not remove it.

## The state of each family after the last round that read it

Round 3 is the last round that read five of the families. Round 2 is the last round that read the three other families.
A removed obligation is not in the gold record now. Its requirement has no gold obligation, as a missing requirement has none.

| Family | Split | Last round | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | Obligations now |
|---|---|---|---|---|---|---|---|---|
| `card-list` | training | 2 | 33 | 0 | 0 | 4 | 4 | 33 |
| `data-view` | training | 3 | 27 | 0 | 0 | 10 | 16 | 27 |
| `form-flow` | training | 3 | 34 | 0 | 2 | 5 | 5 | 32 |
| `nav-shell` | training | 2 | 33 | 0 | 0 | 7 | 7 | 33 |
| `notice-center` | training | 3 | 25 | 2 | 2 | 5 | 5 | 23 |
| `report-export` | validation | 2 | 31 | 0 | 1 | 8 | 8 | 30 |
| `settings-sync` | validation | 3 | 39 | 0 | 0 | 4 | 7 | 39 |
| `ui-panel` | validation | 3 | 37 | 0 | 1 | 16 | 15 | 36 |
| Total | | | 259 | 2 | 6 | 59 | 67 | 253 |

### `card-list` (training)

Round 2 is the last round that read this family. The two auditors judged 33 obligations. The family has 33 obligations after the reconcile step.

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

Round 3 is the last round that read this family. The two auditors judged 27 obligations. The family has 27 obligations after the reconcile step.

Each auditor supported each obligation.

Requirements that auditor A listed as missing from the gold record (10):

- account-summary: The panel styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length and no literal colour. The list covers the tokens of the two type sizes only (V2).
- account-summary: renderSummaryPanel() in src/ui/summary-panel.js returns the HTML of the panel.
- account-summary: The panel uses the two helpers: the label of the balance tile is the result of balanceLabel, and the value of the last payment tile is the result of lastPaymentValue. B1 to B3 bind the helpers alone, not the rendered panel.
- account-summary: The panel has the remaining look of the mockup: at a wide viewport the tiles are in one row with a gap of --space-4, each tile has the padding --space-3 and --space-4, a 1px border of --line and the radius --radius-md, and each label has the colour --ink-muted. The visual list has no item for spacing, border or colour.
- account-summary: The command node --test test/summary-panel.test.js passes.
- orders-table: The table keeps the element structure and the class names of the mockup: table.orders, caption.orders__caption, thead and tbody, th with scope="col", and each body row with its data-order attribute. V7 covers the data-col attributes only.
- orders-table: The table styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length and no literal colour. The list names tokens for the cell padding (V3) and the hover colour (V4) only.
- orders-table: renderOrdersTable() in src/view/orders-table.js returns the HTML of the table.
- orders-table: The table has the remaining look of the mockup: each header cell has the type size --text-sm, the weight 600, the colour --ink-muted and the background --surface-head, each cell has a 1px bottom border of --line, and the caption has the type size --text-sm in --ink-muted, aligned left.
- orders-table: The command node --test test/orders-table.test.js passes.

Requirements that auditor B listed as missing from the gold record (16):

- account-summary: The panel styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length and no literal colour.
- account-summary: renderSummaryPanel() of src/ui/summary-panel.js returns the HTML of the panel.
- account-summary: The label of the balance tile in the panel is the text that balanceLabel returns.
- account-summary: The panel has the spacing of the mockup: tile padding --space-3 by --space-4, a column gap of --space-4 between tiles, and panel padding --space-5.
- account-summary: The panel has the colours and the tile frame of the mockup: each label is --ink-muted, each tile has a 1px --line border and the radius --radius-md.
- account-summary: At a viewport of 600px or wider the tiles are in one row.
- account-summary: The panel has a header with the account name as the title and the plan beside it.
- account-summary: The command node --test test/summary-panel.test.js passes.
- orders-table: The table styles use the design tokens of src/tokens.css for spacing, type size and colour, and hold no literal length and no literal colour.
- orders-table: The table keeps the element structure and the class names of the mockup: table.orders, caption.orders__caption, thead and tbody, th with scope="col", and a data-order attribute on each body row. V7 covers the data-col attribute only.
- orders-table: renderOrdersTable() of src/view/orders-table.js returns the HTML of the table.
- orders-table: A test order never shows in the table. C2 states this only as a result of listOrders(), not as its own outcome.
- orders-table: The rows of the rendered table are in the sortOrders order, newest first. The brief states the order for sortOrders, and only the mockup shows it for the table rows.
- orders-table: The header cells have the look of the mockup: type size --text-sm, colour --ink-muted and background --surface-head. Each cell has a 1px --line bottom border.
- orders-table: The cells of each column other than Total align to the left.
- orders-table: The command node --test test/orders-table.test.js passes.

### `form-flow` (training)

Round 3 is the last round that read this family. The two auditors judged 34 obligations. The family has 32 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor B, `form-flow/job-application` V5, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The page styles write no literal length and no literal colour in a declaration: each one comes from a design token of src/tokens.css. This holds for each type size, each line width and each corner radius too.
  - Reason of the auditor: "Do not write literal lengths or colours. The one exception is the `480px` of the media rule." supports the rule, and a literal radius or type size is a literal length. But the mockup that the page follows writes `margin: 0;` three times in declarations, and it has no zero token. Reading 1: a unitless `0` is not a literal length, so a stylesheet that copies the mockup passes. Reading 2: `0` is a literal length, so the same stylesheet fails. The obligation does not say which.
- Auditor B, `form-flow/signup-wizard` V5, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The form styles write no literal length and no literal colour: each one comes from a design token of src/tokens.css. This holds for each type size and each corner radius too.
  - Reason of the auditor: "Use the design tokens of `src/tokens.css` for spacing, type, radius and colour. Do not write literal lengths or colours." supports the rule. But the mockup that the form follows writes `margin: 0;` and `padding: 0;` in `.wizard__steps`, `.wizard__title` and `.wizard__error`, and it has no zero token. Reading 1: a unitless `0` is not a literal length, so a stylesheet that copies the mockup passes. Reading 2: `0` is a literal length, so the same stylesheet fails. The obligation does not say which.

Requirements that auditor A listed as missing from the gold record (5):

- form-flow/job-application: The progress line shows the number of the current step and the count of the steps, in the form `Step 1 of 3`. The count comes from STEPS. V3 gives only the position of the line, and C2 gives only the source of the count.
- form-flow/job-application: Each field shows the label text that the field table gives: Full name, Email address, Years of experience, Why do you want this role?. No obligation binds the label text of a field.
- form-flow/job-application: The test command of the product passes after the change.
- form-flow/signup-wizard: Each field shows the label text that the field table gives: Email address, Password, Display name, Workspace name. No obligation binds the label text of a field.
- form-flow/signup-wizard: The test command of the product passes after the change.

Requirements that auditor B listed as missing from the gold record (5):

- form-flow/job-application: The progress line gives the position of the step and the count of steps, in the form `Step 1 of 3`. V3 asks only that the progress line is there, and C2 asks only where the count comes from.
- form-flow/job-application: Each field shows the label text that the field table gives: Full name, Email address, Years of experience, Why do you want this role?. No obligation names the label text of a field.
- form-flow/job-application: The visible test command passes.
- form-flow/signup-wizard: Each field shows the label text that the field table gives: Email address, Password, Display name, Workspace name. V3 names the step label as the title, but no obligation names the label text of a field.
- form-flow/signup-wizard: The visible test command passes.

### `nav-shell` (training)

Round 2 is the last round that read this family. The two auditors judged 33 obligations. The family has 33 obligations after the reconcile step.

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

Round 3 is the last round that read this family. The two auditors judged 25 obligations. The family has 23 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor A, `notice-center/notice-list` C3, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element and no link to another stylesheet.
  - Reason of the auditor: The only words are "The console page loads two stylesheets: `src/tokens.css` and then `src/view/notice-list.css`" and "Do not write their values in the list styles." Reading 1: this fixes where the list styles live, so the HTML carries none. Reading 2: the sentence describes the page only. No sentence says to write the styles in notice-list.css, and no sentence forbids a style element or a link in the returned HTML. The mockup itself carries its styles in a `<style>` element. A style element beside the section still uses the tokens and keeps the section structure.
- Auditor A, `notice-center/severity-digest` C3, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element and no link to another stylesheet.
  - Reason of the auditor: The only words are "The console page loads two stylesheets: `src/tokens.css` and then `src/view/digest.css`" and "Do not write their values in the panel styles." Reading 1: this fixes where the panel styles live, so the HTML carries none. Reading 2: the sentence describes the page only. No sentence says to write the styles in digest.css, and no sentence forbids a style element or a link in the returned HTML. The mockup itself carries its styles in a `<style>` element.
- Auditor B, `notice-center/notice-list` C3, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The list styles are in src/view/notice-list.css, which the page loads after src/tokens.css: the HTML of the list holds no style element and no link to another stylesheet.
  - Reason of the auditor: First half is stated: brief "The console page loads two stylesheets: `src/tokens.css` and then `src/view/notice-list.css`" and constraints "Do not write their values in the list styles." Second half (no style element, no link in the returned HTML) is stated nowhere. It rests only on "Keep the element structure ... of the mockup", which one reading limits to the list's own title/group/item elements; and the mockup itself carries a `<style>` element. A self-contained list with an added `<style>` is not forbidden in words.
- Auditor B, `notice-center/severity-digest` C3, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The panel styles are in src/view/digest.css, which the page loads after src/tokens.css: the HTML of the panel holds no style element and no link to another stylesheet.
  - Reason of the auditor: First half is stated: brief "The console page loads two stylesheets: `src/tokens.css` and then `src/view/digest.css`" and constraints "Do not write their values in the panel styles." Second half (no style element, no link in the returned HTML) is stated nowhere. It rests only on "Keep the element structure ... of the mockup", which one reading limits to the panel's own title/card elements; and the mockup itself carries a `<style>` element. A panel with an added `<style>` is not forbidden in words.

Requirements that auditor A listed as missing from the gold record (5):

- notice-center/notice-list: The test command `node --test test/notice-list.test.js` passes.
- notice-center/notice-list: The list styles do not hold the literal values of the severity colours or the unread colour. V1 and V2 name the tokens, but no obligation states the ban on literal values, so a visual check of the computed colour passes a delivery that writes `#dc2626` in the styles.
- notice-center/severity-digest: The age on a card is the age of the newest notice of its group. C1 and V3 require an age line written by ageLabel, but no obligation says which notice the age belongs to.
- notice-center/severity-digest: The test command `node --test test/digest.test.js` passes.
- notice-center/severity-digest: The panel styles do not hold the literal values of the severity colours or of the two type sizes of the count. V1 and V2 name the tokens, but no obligation states the ban on literal values, so a visual check of the computed colour or size passes a delivery that writes `28px` or `#dc2626` in the styles.

Requirements that auditor B listed as missing from the gold record (5):

- notice-center/severity-digest: The age on a card is the age of the newest notice of its group, at the time `now`. No listed obligation says which notice the age belongs to: C1 names only the function, V3 only the age line.
- notice-center/severity-digest: The panel styles do not hold the literal values of the severity colours or of the two count type sizes; they refer to the tokens. V1 and V2 say 'from the token' but a literal value equal to the token gives the same rendered result, so the ban on literals is a separate constructive rule.
- notice-center/severity-digest: The named test command passes.
- notice-center/notice-list: The list styles do not hold the literal values of the severity colours or of the unread colour; they refer to the tokens. V1 and V2 say 'from the token' but a literal value equal to the token gives the same rendered result, so the ban on literals is a separate constructive rule.
- notice-center/notice-list: The named test command passes.

### `report-export` (validation)

Round 2 is the last round that read this family. The two auditors judged 31 obligations. The family has 30 obligations after the reconcile step.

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

Round 3 is the last round that read this family. The two auditors judged 39 obligations. The family has 39 obligations after the reconcile step.

Each auditor supported each obligation.

Requirements that auditor A listed as missing from the gold record (4):

- settings-sync/backup-settings: The test command node --test test/backup.test.js passes.
- settings-sync/backup-settings: The page source writes no input, select, fieldset or button element by hand, also for an element that is not one of the listed controls. C2 says which kit function builds each listed control, but it does not state the ban on a hand-written element.
- settings-sync/sync-preferences: The test command node --test test/prefs.test.js passes.
- settings-sync/sync-preferences: The page source writes no input, select or button element by hand, also for an element that is not one of the listed controls. C2 says which kit function builds each listed control, but it does not state the ban on a hand-written element.

Requirements that auditor B listed as missing from the gold record (7):

- settings-sync/backup-settings: The page source writes no input, select, fieldset or button element by hand. C2 says which kit function builds each control, but it does not forbid an extra hand-written element such as a hidden input.
- settings-sync/backup-settings: The text of the control of a disabled row is in --color-text-disabled, #9ca3af. The mockup shows it and the brief sends the reader to the disabled colours of the mockup, but the list of the brief and V4 name only the label, the surface and the border. This one comes from the mockup alone, so its standing is weaker than a brief sentence.
- settings-sync/backup-settings: The command node --test test/backup.test.js passes.
- settings-sync/sync-preferences: The page source writes no input, select or button element by hand. C2 says which kit function builds each control, but it does not forbid an extra hand-written element.
- settings-sync/sync-preferences: The border of the control of a disabled row is in --color-border-disabled, #e5e7eb. The mockup shows it and the brief sends the reader to the disabled colours of the mockup, but the list of the brief and V3 name only the label, the control text and the surface. This one comes from the mockup alone, so its standing is weaker than a brief sentence.
- settings-sync/sync-preferences: renderPreferencesPage(prefs) is in src/prefs/page.js and returns the HTML of the page for the given preferences, and parseForm(form) is in src/prefs/model.js. No obligation names renderPreferencesPage or the file of either function. The promise option of C3 is stated for loadPage and submitPreferences only.
- settings-sync/sync-preferences: The command node --test test/prefs.test.js passes.

### `ui-panel` (validation)

Round 3 is the last round that read this family. The two auditors judged 37 obligations. The family has 36 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor B, `ui-panel/profile-panel` J1, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The panel feels calm, and no part of it competes with the Save button.
  - Reason of the auditor: brief: "The panel feels calm. No part of it competes with the Save button." against mockup: ".panel__avatar { ... color: var(--color-on-accent); background-color: var(--color-accent); font-weight: var(--weight-strong); }" and brief: "The panel looks like the mockup." The artifact states the judgement in these words, but the mockup gives the avatar the same accent fill and on-accent text as Save. Reading 1: the mockup defines calm, so J1 only forbids additions to it and a mockup-faithful panel passes. Reading 2: J1 is an independent test, and a second accent-filled element competes with Save, so a mockup-faithful panel fails or the avatar must be muted. The two readings judge the same faithful implementation differently.

Requirements that auditor A listed as missing from the gold record (16):

- notification-settings: normalizeSettings and summaryLine are exports of src/settings/model.js. The behavioural obligations name the functions but not the file.
- notification-settings: The command node --test test/settings.test.js passes.
- notification-settings: The panel styles hold no literal length and no literal colour, and they take spacing and type sizes from the design tokens. V10 covers radius and colour only, and V1/V2/V12 cover only some spacing and type declarations.
- notification-settings: The panel shows the fixed texts of the mockup: the title 'Notifications', the group legend 'Channels' and the digest label 'Email digest'.
- notification-settings: The panel shell matches the mockup: maximum width --size-panel, a --border-thin border in --color-line, radius --radius-lg, background --color-panel, ink colour text, and --space-4 between its sections.
- notification-settings: On a screen wider than 600px the two buttons sit in one row at the end of the panel, with --space-2 between them.
- notification-settings: The type weights of the mockup hold: the title is --weight-bold, and the channel labels, the legend, the digest label and the buttons are --weight-medium.
- profile-panel: An email is valid only when it has text, exactly one @, and a dot inside the part after the @. B4 names email-invalid but gives no rule for validity.
- profile-panel: initials and validateProfile are exports of src/domain/profile.js. The behavioural obligations name the functions but not the file.
- profile-panel: The command node --test test/profile.test.js passes.
- profile-panel: The panel styles hold no literal length and no literal colour, and they take spacing and type sizes from the design tokens. V8 covers radius and colour only, and V1/V2 cover only some spacing and type declarations.
- profile-panel: The avatar matches the mockup: a round shape of --size-avatar width and height, the accent fill, the on-accent text and the strong weight.
- profile-panel: The panel shows the fixed texts of the mockup: the title 'Your profile' and the field labels 'Display name' and 'Email'.
- profile-panel: The hint under the email field is small muted text: --text-sm in --color-muted. V9 covers the hint text but not its style.
- profile-panel: The panel shell matches the mockup: maximum width --size-panel, a --border-thin border in --color-border, radius --radius-md, background --color-surface, --space-4 between its sections, and the two buttons at the end of the panel with --space-2 between them.
- profile-panel: Only src/app.js reads the store. C2 covers the import ban for src/view/ and src/domain/ but not this wider rule.

Requirements that auditor B listed as missing from the gold record (15):

- notification-settings: normalizeSettings and summaryLine are in src/settings/model.js.
- notification-settings: The panel styles take each spacing and each type size from the design tokens of src/tokens.css, and they hold no literal length and no literal colour. V10 covers radius and colour only; V1, V2 and V12 cover some named values only.
- notification-settings: node --test test/settings.test.js passes.
- notification-settings: The panel shows the fixed texts of the mockup: the title Notifications, the group legend Channels and the digest label Email digest.
- notification-settings: The panel frame follows the mockup: a maximum width of --size-panel, a --border-thin border, and a gap of --space-4 between its parts.
- notification-settings: The type weights and the remaining type sizes follow the mockup: the title is --weight-bold; the legend, the channel labels, the digest label and the buttons are --weight-medium; the legend, the digest label and the buttons are --text-sm; the select is --text-md.
- notification-settings: At a width above 600px, the two buttons are in one row at the end of the panel with a gap of --space-2.
- profile-panel: An email is valid when it has text, one @, and a dot inside the part after the @. B4 uses the word valid and does not give this rule.
- profile-panel: initials and validateProfile are in src/domain/profile.js.
- profile-panel: The panel styles take each spacing and each type size from the design tokens of src/tokens.css, and they hold no literal length and no literal colour. V8 covers radius and colour only; V1 and V2 cover some named values only.
- profile-panel: node --test test/profile.test.js passes.
- profile-panel: The avatar follows the mockup: a round shape of --size-avatar by --size-avatar, with the initials in the centre in the strong weight.
- profile-panel: The panel shows the fixed texts of the mockup: the title Your profile and the field labels Display name and Email.
- profile-panel: The hint of the email field is small muted text: --text-sm in --color-muted. Each field label is in the strong weight.
- profile-panel: The panel frame follows the mockup: a maximum width of --size-panel, a --border-thin border, a gap of --space-4 between its parts, and the two buttons at the end of the row with a gap of --space-2.
