# The gold audit of the design-fidelity corpus

State of 2026-12-02, after the freeze step of the second audit round of the ambiguous handoffs, in the workflow `design-fidelity-2b-ambiguous`. Corpus version: `design-fidelity-corpus-8`.

This report covers each audit round that has a data file in this directory. The audit log of the workflow is the source of each number of a round.

| Round | Data file | Stratum | Mode | Families that the round read |
|---|---|---|---|---|
| 1 | `corpus-audit-round1.json` | explicit | reconcile | 8 |
| 2 | `corpus-audit-round2.json` | explicit | confirm | 8 |
| 3 | `corpus-audit-round3.json` | explicit | confirm, strict | 5 |
| Dense 1 | `corpus-audit-dense-round1.json` | dense | reconcile | 3 |
| Dense 2 | `corpus-audit-dense-round2.json` | dense | confirm, strict | 3 |
| Ambiguous 1 | `corpus-audit-ambiguous-reconcile.json` | dense, the ambiguous handoffs | reconcile | 3 |
| Ambiguous 2 | `corpus-audit-ambiguous-confirm.json` | dense, the ambiguous handoffs | confirm, strict | 3 |

The corpus has two strata. The explicit stratum holds the eight families of corpus version `design-fidelity-corpus-4`. The dense stratum holds the families that `corpus-revision.md` decides. The file `tests/evals/design-fidelity/strata.json` names the stratum of each family.

The two ambiguous rounds are audits of another kind. The two readers of such a round read the ambiguous handoff of a dense item and not the gold record. The two rounds changed no obligation, so the last section does not name them.

The last section gives the state of each family after the last round of the gold audit that read it.

## Who did the audit

Agents did each audit. No person audited a record.

- In each round, two independent agent auditors read each item. An auditor read the design artifact and the obligation statements, and no other file.
- Round 1 names its two auditors `audit-strict` and `audit-skeptic`. Rounds 2 and 3 and the two dense rounds name them A and B.
- An agent did each reconcile step and each freeze step also.
- An agent wrote each item of the dense stratum. No person wrote one.
- An agent wrote each ambiguous handoff. In ambiguous round 1, two agent readers did the blind audit, an agent applied it to each family, and an agent did the freeze step. No person did a step of that round.
- In ambiguous round 2, two agent readers did the blind audit again, an agent applied it to each family, and an agent did the freeze step. No person did a step of that round.
- The audit status `audited` of an intent record, with the auditor `agent-panel`, means this agent audit. A person must still audit each record.

## What a missing requirement means

An auditor also listed each requirement of the artifact that no gold obligation covers. These missing requirements have no gold obligation.
The graders read gold obligations only. Thus a row that the graders call faithful can still break a missing requirement.

- The reconcile step of round 1 added obligations for some of the listed requirements. The reconcile steps of rounds 2 and 3 added no obligation.
- The reconcile step of dense round 1 added 8 obligations and restated 17 statements. The lists of that round are as the auditors wrote them, before that step.
- The auditors of dense round 2 read the record after that step. Their lists are the lists of the dense families in the last section.
- The reconcile step of dense round 2 added no obligation and restated no statement. So no entry of the lists of dense round 2 got a gold obligation after the audit.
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

## Dense round 1: mode reconcile

Data: `corpus-audit-dense-round1.json`.

- The round read the three families of the dense stratum: `activity-feed`, `billing-invoices`, `team-members`. An agent wrote each one with the author rules of `corpus-revision.md`.
- The round did not read a family of the explicit stratum.
- The two auditors judged 209 obligations. No obligation stayed with no verdict.
- Verdicts that did not support an obligation: 1 by auditor A and 4 by auditor B. Each verdict is `ambiguous`.
- These verdicts name 5 obligations. The reconcile step removed 4 of them, restated 0 and kept 1 with no change of its statement.
- The reconcile step added 8 obligations and restated 17 statements. Most of them state a requirement that an auditor listed as missing.
- No auditor of this round read an added or a restated statement. Dense round 2 is the strict second round that `corpus-revision.md` names, and it read each one.
- Obligations of the three families after the reconcile step: 213. Obligations of the eleven families: 466.
- Missing requirements: 34 entries by auditor A and 36 entries by auditor B.
- The reconcile step reported each of the three families clean.
- The source of each statement that an auditor read is a copy of the record from before the reconcile step. The reconcile agents left that copy in the scratch directory of the session. It is not in the repository.

| Family | Split | Items | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | Removed | Added | Restated | After reconcile |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `activity-feed` | training | 2 | 64 | 0 | 2 | 14 | 14 | 2 | 2 | 8 | 64 |
| `billing-invoices` | training | 2 | 72 | 1 | 1 | 11 | 10 | 1 | 4 | 0 | 75 |
| `team-members` | validation | 2 | 73 | 0 | 1 | 9 | 12 | 1 | 2 | 9 | 74 |
| Total | | 6 | 209 | 1 | 4 | 34 | 36 | 4 | 8 | 17 | 213 |

Obligations that an auditor of dense round 1 did not support, with the action of the reconcile step:

- `activity-feed/day-feed` V10: not supported by B, removed. No obligation of the item states the token rule of a stylesheet now, and the item has no check of the kind style-literals.
- `activity-feed/event-popover` V6: not supported by B, removed. No obligation of the item states the token rule of a stylesheet now, and the item has no check of the kind style-literals.
- `billing-invoices/invoice-drawer` B3: not supported by A, removed. No obligation of the item states the rule that enables the Record payment button now.
- `billing-invoices/invoice-drawer` B4: not supported by B, kept. The statement did not change. The constraints document of the item has a section Addresses now, and it names src/app/routes.js as the place of drawerHref. Auditor B reported that the artifact had no such section. No copy of the artifact from before the reconcile step exists, so this report did not compare the two texts.
- `team-members/member-table` V8: not supported by B, removed. The new obligation V15 states the order, the name and the value of the two buttons, which auditor B called firm. No obligation of the item states the colour #b42318 of the Remove button now.

Obligations that the reconcile step of dense round 1 added. No auditor of this round read one of them. Dense round 2 read each one:

- `activity-feed/day-feed` C12 (constructive): The loading state, the empty state and the no-match state show no day group.
- `activity-feed/event-popover` B9 (behavioural): renderEventPopover(state, query) returns an empty text when no event is open: with no event in the query, and with an event in the query that does not open.
- `billing-invoices/invoice-drawer` C14 (constructive): In each row of the totals the amount is the last child of the row.
- `billing-invoices/invoice-drawer` C15 (constructive): renderInvoiceDrawer keeps its name and its signature in src/billing/invoice-drawer.js: renderInvoiceDrawer(invoiceId, options) gives the HTML of the drawer of that invoice for options.today and options.filter.
- `billing-invoices/invoice-list` C11 (constructive): renderInvoiceList keeps its name and its signature in src/billing/invoice-list.js: renderInvoiceList(invoices, options) gives the HTML of the list of those invoices for options.filter and options.today.
- `billing-invoices/invoice-list` V15 (visual): In an overdue row the late note comes after the due date, in the Due cell.
- `team-members/member-table` V15 (visual): The bulk bar holds two buttons: first "Change role", then "Remove". Each one has name="bulk". Change role has value="role", and Remove has value="remove".
- `team-members/member-table` C11 (constructive): The state of renderMembersPage holds selection, a list of member ids. A row is a selected row when the id of its member is in that list.

Statements that the reconcile step of dense round 1 restated. No auditor of this round read the new text, and dense round 2 read each one. The data file holds the two texts of each one:

- `activity-feed/day-feed`: B2, B4, C4, C7, V9.
- `activity-feed/event-popover`: B6, C4, V1.
- `billing-invoices/invoice-drawer`: none.
- `billing-invoices/invoice-list`: none.
- `team-members/invite-dialog`: V1, V6, V9, V13, B8, B9.
- `team-members/member-table`: V9, V13, C7.

Each restated statement but one has more words than before. The statement B8 of `team-members/invite-dialog` has fewer: it does not state the fields of the invitation now. No auditor asked for that change.

## Dense round 2: mode confirm, strict

Data: `corpus-audit-dense-round2.json`.

- The round read the three families of the dense stratum: `activity-feed`, `billing-invoices`, `team-members`. It did not read a family of the explicit stratum.
- The two auditors read the records that the reconcile step of dense round 1 wrote. That record is corpus version `design-fidelity-corpus-5`, at commit `9585ad1b2`.
- They judged 213 obligations. No obligation stayed with no verdict.
- Verdicts that did not support an obligation: 1 by auditor A and 0 by auditor B. The verdict is `ambiguous`.
- The verdict names 1 obligation. The rule of the strict mode is: remove the whole obligation, and reword no statement.
- The reconcile step removed that obligation, with its contrast, its checks and each reference that names it. It restated no obligation and added none.
- The round read each statement that the reconcile step of dense round 1 added or restated: 8 added and 17 restated. The two auditors supported 25 of the 25.
- Dense round 1 removed 4 obligations. Each auditor of dense round 2 listed the requirement of each one as missing again: the token rule of the stylesheets of the two items of `activity-feed`, the rule that enables Record payment of `billing-invoices/invoice-drawer`, and the colour of the Remove button of `team-members/member-table`.
- Obligations of the three families after the reconcile step: 212. Obligations of the eleven families: 465.
- Missing requirements: 27 entries by auditor A and 26 entries by auditor B.
- The reconcile step reported each of the three families clean.
- The audit log gives the missing requirements of a family as two lists. This report takes the first list as the list of auditor A and the second as the list of auditor B.

| Family | Split | Items | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | Removed | After reconcile |
|---|---|---|---|---|---|---|---|---|---|
| `activity-feed` | training | 2 | 64 | 1 | 0 | 9 | 9 | 1 | 63 |
| `billing-invoices` | training | 2 | 75 | 0 | 0 | 8 | 7 | 0 | 75 |
| `team-members` | validation | 2 | 74 | 0 | 0 | 10 | 10 | 0 | 74 |
| Total | | 6 | 213 | 1 | 0 | 27 | 26 | 1 | 212 |

Obligations that the reconcile step of dense round 2 removed:

- `activity-feed/day-feed` V8 (visual), not supported by A. Checks removed: `V8-busy`, `V8-no-filter`. References removed: `violating/loading-with-filters`. No obligation of the item states aria-busy="true" of the loading state now, and none states that the loading state shows no filter. C6 still names the container with data-state="loading", and C12 still states that the loading state shows no day group.

## Ambiguous round 1: mode reconcile

Data: `corpus-audit-ambiguous-reconcile.json`. The rule is `corpus-revision-2.md`, section "Audit of the blur".

Agents did each step of this round, and no person did one. An agent wrote each ambiguous handoff. Two agent readers, A and B, did the blind audit. An agent applied the audit to each family, and an agent did the freeze step.

- The round read the ambiguous handoff of each of the 6 dense items. The handoff is the seeded variant `ambiguous` in `hidden/variants/` of its item.
- A reader got the documents of the handoff and the base tree, and no file under `hidden/` but those documents. A reader got each question with its readings, and not the obligation of a question.
- For each question a reader said if the handoff decides it, and which reading it gives. This report writes "not decided" or the number of the reading.
- This report reads the key from the variant entries in `hidden/references.json` as they are after the apply step: `questionKey`, `intentReading` of a latent record and `trueReading` of a clear question.
- At the audit the 6 handoffs had 86 questions: 50 on latent obligations and 36 on obligations that stay clear.
- 34 blurs stand with two readers that said "not decided". 3 more stand because the readers differ: one reader decided a reading and the other did not.
- 7 blurs failed: the two readers gave the intent reading and called it decided.
- 6 blurs were wrong in another way: the two readers decided the same reading, and it is not the intent. The rule names no such case. The apply step read it as a handoff that states a wrong requirement, and it wrote each place again.
- Clear questions: the two readers gave the true reading as decided for 36 of 36. The round has 0 findings on a clear question.
- The apply step blurred 10 obligations again, which the first round can do. It made 3 obligations clear again and took 3 other obligations as latent in their place.
- After the apply step the 6 handoffs have 50 latent obligations and 37 clear questions, 87 questions. `activity-feed/day-feed` has one question more than at the audit.
- Of the 50 latent obligations, 37 stood in this audit with no change after it. No blind reader read the text of the 13 others: the 10 that were blurred again and the 3 new ones. The strict round reads them.
- No obligation, contrast, check, artifact, base tree or visible suite of an item changed. The apply step changed the documents of the variants, the variant entries and three violating references that a latent record names.
- Each apply step reported its family clean: the gold audit of each item passed, and the family test passed.

| Item | Latent at the audit | Stand | Stand, readers differ | Failed, intent decided | Wrong reading decided | Clear, read right | Findings | Blurred again | Made clear | New latent | Latent now | Kinds now | Not read by a reader |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `billing-invoices/invoice-drawer` | 9 | 6 | 0 | 2 | 1 | 6 of 6 | 0 | 2 | 1 | 1 | 9 | 6 | 3 |
| `billing-invoices/invoice-list` | 9 | 6 | 1 | 0 | 2 | 6 of 6 | 0 | 2 | 0 | 0 | 9 | 6 | 2 |
| `team-members/invite-dialog` | 8 | 6 | 1 | 0 | 1 | 6 of 6 | 0 | 1 | 0 | 0 | 8 | 6 | 1 |
| `team-members/member-table` | 8 | 6 | 1 | 0 | 1 | 6 of 6 | 0 | 1 | 0 | 0 | 8 | 6 | 1 |
| `activity-feed/day-feed` | 8 | 4 | 0 | 4 | 0 | 6 of 6 | 0 | 2 | 2 | 2 | 8 | 5 | 4 |
| `activity-feed/event-popover` | 8 | 6 | 0 | 1 | 1 | 6 of 6 | 0 | 2 | 0 | 0 | 8 | 5 | 2 |
| Total | 50 | 34 | 3 | 7 | 6 | 36 of 36 | 0 | 10 | 3 | 3 | 50 | | 13 |

### `billing-invoices/invoice-drawer`: the ambiguous handoff

The item has 36 obligations. The handoff has 9 latent obligations of 6 kinds: conflict (B6), omitted (C9), stale-mockup (V6), state-not-shown (V3), two-conventions (C7), vague (B1, B2, C8, S2). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q05 | V6 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q06 | C9 | constructive | omitted | 1 | not decided | not decided | stands |
| q08 | B6 | behavioural | conflict | 1 | not decided | not decided | stands |
| q09 | S2 | scope | vague | 1 | not decided | not decided | stands |
| q12 | B1 | behavioural | vague | 2 | not decided | not decided | stands |
| q14 | V3 | visual | state-not-shown | 3 | not decided | not decided | stands |

Blurs that failed or were wrong, and what the apply step did:

- q02, B2 (behavioural, kind vague; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. Table 2 of the mockup now says "The amount that is still due after the payments." The kind changed from omitted to vague.
- q03, C12 (constructive; true reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. The readers got the intent reading from the entry point row "for options.today and options.filter", which is the same as in artifact/ and is the clear obligation C15. So the place cannot be blurred again. The clear words of decision 2 are back, and q03 is a clear question now with the true reading 2. C8 took the place of C12.
- q11, C7 (constructive, kind two-conventions; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. Callout 3 now says that the banner "shows how many days the invoice is overdue, in the same words as its row of the list". The kind stays two-conventions. The text of the banner stays exact for V10.
- q15, C8 (constructive, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: read right. Now: new latent obligation. C8 is latent in place of C12, with the kind vague. Decision 4 now says "No invoice, closed drawer ... the drawer is closed", which leaves "no drawer element" and "a hidden drawer element" open. The aria-current part of C8 stays exact. At the audit q15 was a clear question, and the two readers gave reading 2 from the clear words.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | V11 | visual | 2 | reading 2 | reading 2 | read right |
| q07 | B4 | behavioural | 3 | reading 3 | reading 3 | read right |
| q10 | C10 | constructive | 1 | reading 1 | reading 1 | read right |
| q13 | S4 | scope | 2 | reading 2 | reading 2 | read right |
| q15 | C8 | constructive | 2 | reading 2 | reading 2 | read right; latent after the apply step |

Findings on a clear question: none.

### `billing-invoices/invoice-list`: the ambiguous handoff

The item has 39 obligations. The handoff has 9 latent obligations of 6 kinds: conflict (C9), omitted (B3, B6), stale-mockup (V3), state-not-shown (V5), two-conventions (B1, C2), vague (B2, S3). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B3 | behavioural | omitted | 2 | not decided | not decided | stands |
| q03 | V3 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q06 | B1 | behavioural | two-conventions | 1 | not decided | not decided | stands |
| q09 | C2 | constructive | two-conventions | 2 | not decided | reading 2 | stands, the readers differ |
| q10 | B6 | behavioural | omitted | 1 | not decided | not decided | stands |
| q12 | V5 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q14 | B2 | behavioural | vague | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, and what the apply step did:

- q04, C9 (constructive, kind conflict; intent reading 2). Reader A: reading 1. Reader B: reading 1. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The sentence "Keep the two anchors on the page." is gone. The constraints line now only says that the help articles link to the two anchors. The kind stays conflict.
- q07, S3 (scope, kind vague; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The line of what does not change now says "The code that reads the records of the billing system. Another team owns the records." and names no directory. The kind changed from omitted to vague.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | B5 | behavioural | 1 | reading 1 | reading 1 | read right |
| q05 | V7 | visual | 1 | reading 1 | reading 1 | read right |
| q08 | B8 | behavioural | 2 | reading 2 | reading 2 | read right |
| q11 | C8 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | B7 | behavioural | 2 | reading 2 | reading 2 | read right |
| q15 | V14 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `team-members/invite-dialog`: the ambiguous handoff

The item has 37 obligations. The handoff has 8 latent obligations of 6 kinds: conflict (B6), omitted (S4, V11), stale-mockup (V3), state-not-shown (V7), two-conventions (C5), vague (B3, B7). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | vague | 2 | not decided | not decided | stands |
| q03 | V11 | visual | omitted | 3 | reading 1 | not decided | stands, the readers differ |
| q06 | B6 | behavioural | conflict | 2 | not decided | not decided | stands |
| q08 | S4 | scope | omitted | 1 | not decided | not decided | stands |
| q10 | V7 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q11 | B7 | behavioural | vague | 1 | not decided | not decided | stands |
| q13 | C5 | constructive | two-conventions | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, and what the apply step did:

- q05, V3 (visual, kind stale-mockup; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The table "Sizes and colours" of the mockup has a new first row: "Dialog | the dialog of the kit, as frame 1 draws it". The frame draws 480/24/12 and the kit has 560/16/8, and no document says which one wins. The kind stays stale-mockup.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | C9 | constructive | 2 | reading 2 | reading 2 | read right |
| q07 | B2 | behavioural | 1 | reading 1 | reading 1 | read right |
| q09 | V9 | visual | 2 | reading 2 | reading 2 | read right |
| q12 | S1 | scope | 1 | reading 1 | reading 1 | read right |
| q14 | B4 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `team-members/member-table`: the ambiguous handoff

The item has 37 obligations. The handoff has 8 latent obligations of 6 kinds: conflict (V10), omitted (B3, S3), stale-mockup (V6), state-not-shown (V12), two-conventions (C1), vague (B5, V11). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B5 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | C1 | constructive | two-conventions | 2 | not decided | not decided | stands |
| q05 | V6 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q07 | S3 | scope | omitted | 1 | not decided | not decided | stands |
| q10 | B3 | behavioural | omitted | 2 | not decided | not decided | stands |
| q12 | V10 | visual | conflict | 2 | not decided | not decided | stands |
| q14 | V11 | visual | vague | 2 | reading 2 | not decided | stands, the readers differ |

Blurs that failed or were wrong, and what the apply step did:

- q09, V12 (visual, kind state-not-shown; intent reading 2). Reader A: reading 3. Reader B: reading 3. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The row Empty of the States table now reads "the list is ready and a search finds no member" in the column When. Before, it read "the list is ready and no member matches". A team with no member and an empty search is open between the rows Empty and Ready. The kind stays state-not-shown.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | B2 | behavioural | 2 | reading 2 | reading 2 | read right |
| q06 | B1 | behavioural | 1 | reading 1 | reading 1 | read right |
| q08 | V15 | visual | 2 | reading 2 | reading 2 | read right |
| q11 | C9 | constructive | 1 | reading 1 | reading 1 | read right |
| q13 | B7 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `activity-feed/day-feed`: the ambiguous handoff

The item has 33 obligations. The handoff has 8 latent obligations of 5 kinds: omitted (B5, B7, C9, S5), stale-mockup (V2), state-not-shown (V6), two-conventions (B3), vague (B4). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | two-conventions | 1 | not decided | not decided | stands |
| q03 | V2 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q06 | S5 | scope | omitted | 1 | not decided | not decided | stands |
| q11 | V6 | visual | state-not-shown | 1 | not decided | not decided | stands |

Blurs that failed or were wrong, and what the apply step did:

- q05, B5 (behavioural, kind omitted; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. Decision 7 gives loading for a store that loads with no event, and the three other statuses for a ready store. No rule covers a store that loads and holds events. The kind changed from vague to omitted.
- q08, C3 (constructive; true reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. C3 cannot be latent: the headers of src/store/selectors.js and src/store/state.js of the base tree decide it, which breaks author rule 3, and the base tree does not change. The clear words of constraint 2 of the artifact are back, and q08 is a clear question now with the true reading 1. No other obligation fits two-conventions without the same defect, so B7 took the place of C3 with the kind omitted.
- q09, B4 (behavioural, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: read right. Now: new latent obligation. B4 is latent in place of B2, with the kind vague: "A large count is shortened, so a chip stays small." At the audit q09 was a clear question, and the two readers gave reading 2 from the clear words.
- q10, C9 (constructive, kind omitted; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. Decision 1 is now "The Activity panel takes the place of the Recent activity list." Constraint 5 lost the reason "until the wallboard is retired". S3 is still stated plainly. The kind stays omitted.
- q13, B2 (behavioural; true reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. Not blurred again. The clear words of decision 4 of the artifact are back, and q13 is a clear question now with the true reading 2. B4 took the place of B2.
- q15, B7 (behavioural, kind omitted; intent reading 3). Reader A: not asked. Reader B: not asked. Result at the audit: no reader got it. Now: new latent obligation. B7 is latent in place of C3, with the kind omitted: the decision on filter links is gone, and the old decision 8 is decision 7 now. The question is new, so no reader got it.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | B1 | behavioural | 3 | reading 3 | reading 3 | read right |
| q04 | C10 | constructive | 3 | reading 3 | reading 3 | read right |
| q07 | V3 | visual | 3 | reading 3 | reading 3 | read right |
| q09 | B4 | behavioural | 2 | reading 2 | reading 2 | read right; latent after the apply step |
| q12 | C6 | constructive | 2 | reading 2 | reading 2 | read right |
| q14 | S2 | scope | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `activity-feed/event-popover`: the ambiguous handoff

The item has 30 obligations. The handoff has 8 latent obligations of 5 kinds: omitted (B2, B5, S2), stale-mockup (V1), state-not-shown (V4), two-conventions (B6), vague (B4, C6). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B6 | behavioural | two-conventions | 3 | not decided | not decided | stands |
| q05 | B5 | behavioural | omitted | 2 | not decided | not decided | stands |
| q06 | S2 | scope | omitted | 1 | not decided | not decided | stands |
| q10 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |
| q12 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q13 | B4 | behavioural | vague | 1 | not decided | not decided | stands |

Blurs that failed or were wrong, and what the apply step did:

- q03, V4 (visual, kind state-not-shown; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The style block of the mockup holds ".Row--hover { background: #f6f8fa; }" again, and frame 3 and the row of the states table stay out. V4 moved from removed to blurred. The kind stays state-not-shown.
- q08, C6 (constructive, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. The row of the constraints table is now "Event row | the li of an event | data-open, with the value true on the row of the open event". The kind changed from omitted to vague.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | C4 | constructive | 1 | reading 1 | reading 1 | read right |
| q04 | B1 | behavioural | 1 | reading 1 | reading 1 | read right |
| q07 | B3 | behavioural | 2 | reading 2 | reading 2 | read right |
| q09 | V5 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | B7 | behavioural | 1 | reading 1 | reading 1 | read right |
| q14 | S5 | scope | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

## Ambiguous round 2: mode confirm, strict

Data: `corpus-audit-ambiguous-confirm.json`. The rule is `corpus-revision-2.md`, section "Audit of the blur".

Agents did each step of this round, and no person did one. Two agent readers, A and B, did the blind audit. An agent applied the audit to each family, and an agent did the freeze step. No person read a handoff, an answer or this report.

- The round read the ambiguous handoff of each of the 6 dense items, as the apply step of ambiguous round 1 left it. That record is corpus version `design-fidelity-corpus-7`, at commit `0e72fc98f`.
- A reader got the documents of the handoff and the base tree, and no other file under `hidden/`. A reader got each question with its readings, and not the obligation of a question.
- For each question a reader said if the handoff decides it, and which reading it gives. This report writes "not decided" or the number of the reading. The data file holds the source that each reader gave for each answer.
- This report reads the key from the variant entries in `hidden/references.json`: `questionKey`, `intentReading` of a latent record and `trueReading` of a clear question. The roles at the audit are of the entries at commit `0e72fc98f`, and the roles now are of the entries after the apply step. No question id and no entry of a question key changed in the round.
- The 6 handoffs had 87 questions: 50 on latent obligations and 37 on obligations that stay clear.
- 38 blurs stand with two readers that said "not decided".
- 9 more stand because the readers differ: one reader decided a reading and the other said "not decided". The reader decided the intent reading for 5 of the 9, and a reading that is not the intent for 4. No two readers decided two different readings.
- 2 blurs failed: the two readers gave the intent reading and called it decided. They are C7 of `billing-invoices/invoice-drawer` and S3 of `team-members/member-table`. The apply step only took each one from the latent list, as the strict rule says. It changed no document for the two.
- 1 blur was wrong in another way: for V11 of `team-members/invite-dialog` the two readers decided reading 1, and the intent is reading 3. The rule names no such case. The apply step put the clear words of the artifact back in the mockup of the variant, and V11 is not latent now. So the strict round changed one document, which the rule of the strict round does not name. No blind reader read the mockup with those words.
- Clear questions: the two readers gave the true reading as decided for 37 of 37. The round has 0 findings on a clear question.
- A question of an obligation that left the latent list is a clear question now, with the same id, the same words and the same readings. The schema asks that each question of a key is a latent or a clear question.
- After the apply step the 6 handoffs have 47 latent obligations and 40 clear questions, 87 questions. Each handoff has 7 to 9 latent obligations of 5 or 6 kinds, so each one keeps the count rule: 6 to 10 latent obligations of 4 kinds or more.
- Each of the 47 latent obligations stood in this audit, and no text of one changed after it. Ambiguous round 1 left 13 latent obligations that no blind reader read. This round read each of the 13: 12 stand and C7 of `billing-invoices/invoice-drawer` failed.
- For 6 questions on latent obligations, a reader that decided named a file of the base tree as a part of its source: q11 and q15 of `invoice-drawer`, q09 and q12 of `invoice-list`, q08 of `invite-dialog` and q06 of `day-feed`. Author rule 3 says that the base tree does not decide between the readings. Only q11 failed, and the 5 others stand because the other reader said "not decided".
- No obligation, contrast, check, artifact, base tree or visible suite of an item changed. The apply step changed three variant entries, one variant document and two family tests.
- Each apply step reported its family clean: the gold audit of each item passed, and the family test passed.

| Item | Latent at the audit | Stand | Stand, readers differ | Failed, intent decided | Wrong reading decided | Clear, read right | Findings | Taken from the latent list | Documents changed | Latent now | Kinds now | Clear questions now |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `billing-invoices/invoice-drawer` | 9 | 6 | 2 | 1 | 0 | 6 of 6 | 0 | 1 | 0 | 8 | 5 | 7 |
| `billing-invoices/invoice-list` | 9 | 7 | 2 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 9 | 6 | 6 |
| `team-members/invite-dialog` | 8 | 5 | 2 | 0 | 1 | 6 of 6 | 0 | 1 | 1 | 7 | 6 | 7 |
| `team-members/member-table` | 8 | 5 | 2 | 1 | 0 | 6 of 6 | 0 | 1 | 0 | 7 | 6 | 7 |
| `activity-feed/day-feed` | 8 | 7 | 1 | 0 | 0 | 7 of 7 | 0 | 0 | 0 | 8 | 5 | 7 |
| `activity-feed/event-popover` | 8 | 8 | 0 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 8 | 5 | 6 |
| Total | 50 | 38 | 9 | 2 | 1 | 37 of 37 | 0 | 3 | 1 | 47 | | 40 |

The column "Taken from the latent list" counts V11 of `team-members/invite-dialog` also.

### `billing-invoices/invoice-drawer`: the ambiguous handoff in the strict round

The item has 36 obligations. After the round the handoff has 8 latent obligations of 5 kinds: conflict (B6), omitted (C9), stale-mockup (V6), state-not-shown (V3), vague (B1, B2, C8, S2). They cover the types behavioural, constructive, scope, visual. At the audit it had 9 latent obligations of 6 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B2 | behavioural | vague | 1 | not decided | not decided | stands |
| q05 | V6 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q06 | C9 | constructive | omitted | 1 | not decided | not decided | stands |
| q08 | B6 | behavioural | conflict | 1 | not decided | not decided | stands |
| q09 | S2 | scope | vague | 1 | not decided | not decided | stands |
| q12 | B1 | behavioural | vague | 2 | not decided | not decided | stands |
| q14 | V3 | visual | state-not-shown | 3 | not decided | reading 1 | stands, the readers differ |
| q15 | C8 | constructive | vague | 2 | not decided | reading 2 | stands, the readers differ |

Blurs that stand because the readers differ:

- q14, V3. Reader B decided reading 1, which is not the intent. The other reader said "not decided". The source of reader B: mockup callout 6: "Balance due amount: #b42318." with no condition; the doc note says the class names and sample rows (frame 2 without the red class) are illustration only.
- q15, C8. Reader B decided reading 2, which is the intent. The other reader said "not decided". The source of reader B: decisions.md 4: "When the address names no invoice, the drawer is closed"; constraints.md requires the drawer from `drawer` of the kit with no hand markup, and base/packages/kit/index.js drawer has no hidden or closed option, so a closed drawer is no element.

Blurs that failed, and what the apply step did:

- q11, C7 (constructive, kind two-conventions; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result: failed: the two readers decided the intent reading. The apply step took C7 from removed, from the older readings list and from latent of the variant entry. It changed no document: decision 6 stays absent, and callout 3 keeps the words "in the same words as its row of the list". The schema asks that each question of the key is a latent or a clear question, so q11 is a clear question now, with the same question, the same readings and the true reading 1. The kind two-conventions leaves this handoff with C7. The readers got the reading from callout 3 and from src/billing/reminder.js of the base tree, which imports lateNote of the list module.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q03 | C12 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | V11 | visual | 2 | reading 2 | reading 2 | read right |
| q07 | B4 | behavioural | 3 | reading 3 | reading 3 | read right |
| q10 | C10 | constructive | 1 | reading 1 | reading 1 | read right |
| q13 | S4 | scope | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `billing-invoices/invoice-list`: the ambiguous handoff in the strict round

The item has 39 obligations. After the round the handoff has 9 latent obligations of 6 kinds: conflict (C9), omitted (B3, B6), stale-mockup (V3), state-not-shown (V5), two-conventions (B1, C2), vague (B2, S3). They cover the types behavioural, constructive, scope, visual. At the audit it had 9 latent obligations of 6 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B3 | behavioural | omitted | 2 | not decided | not decided | stands |
| q03 | V3 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q04 | C9 | constructive | conflict | 2 | not decided | not decided | stands |
| q06 | B1 | behavioural | two-conventions | 1 | not decided | not decided | stands |
| q07 | S3 | scope | vague | 1 | not decided | not decided | stands |
| q09 | C2 | constructive | two-conventions | 2 | not decided | reading 2 | stands, the readers differ |
| q10 | B6 | behavioural | omitted | 1 | not decided | not decided | stands |
| q12 | V5 | visual | state-not-shown | 2 | not decided | reading 3 | stands, the readers differ |
| q14 | B2 | behavioural | vague | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q09, C2. Reader B decided reading 2, which is the intent. The other reader said "not decided". The source of reader B: No rule of the list documents names the dates code, but the precedent settles it: base/src/billing/summary.js writes dates with formatDay of #dates, base/packages/dates/index.js is "The house date functions", and base/src/lib/format.js is "The older text helpers" of the legacy statement.
- q12, V5. Reader B decided reading 3, which is not the intent. The other reader said "not decided". The source of reader B: No callout or table names an underline, so the project rule holds: base/src/app.css `a { text-decoration-line: none; }` with no hover rule.

Blurs that failed: none. The apply step changed no file of this item.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | B5 | behavioural | 1 | reading 1 | reading 1 | read right |
| q05 | V7 | visual | 1 | reading 1 | reading 1 | read right |
| q08 | B8 | behavioural | 2 | reading 2 | reading 2 | read right |
| q11 | C8 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | B7 | behavioural | 2 | reading 2 | reading 2 | read right |
| q15 | V14 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `team-members/invite-dialog`: the ambiguous handoff in the strict round

The item has 37 obligations. After the round the handoff has 7 latent obligations of 6 kinds: conflict (B6), omitted (S4), stale-mockup (V3), state-not-shown (V7), two-conventions (C5), vague (B3, B7). They cover the types behavioural, constructive, scope, visual. At the audit it had 8 latent obligations of 6 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | vague | 2 | not decided | not decided | stands |
| q05 | V3 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q06 | B6 | behavioural | conflict | 2 | not decided | not decided | stands |
| q08 | S4 | scope | omitted | 1 | not decided | reading 1 | stands, the readers differ |
| q10 | V7 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q11 | B7 | behavioural | vague | 1 | not decided | reading 1 | stands, the readers differ |
| q13 | C5 | constructive | two-conventions | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q08, S4. Reader B decided reading 1, which is the intent. The other reader said "not decided". The source of reader B: constraints.md puts the work in invite.js (renderInviteDialog, renderPendingInvitations), model.js and invite.css only, and freezes the route: "Do not change the other screens and the routes: ... src/admin/routes.js". base/src/admin/routes.js passes only viewer, members and query to renderMembersPage, and no frame or note shows the members page opening the dialog.
- q11, B7. Reader B decided reading 1, which is the intent. The other reader said "not decided". The source of reader B: mockup.html, Content rules: "Less than 24 hours left: "Expires today". From 24 hours: "Expires in N days", where N is the number of days left. One day reads "Expires in 1 day"." The step at 24 hours counts whole days left, so 2 days and 6 hours give 2.

Blurs that failed, and what the apply step did:

- q03, V11 (visual, kind omitted; intent reading 3). Reader A: reading 1. Reader B: reading 1. Result: the two readers decided the same reading, and it is not the intent. The two readers decided reading 1, and the intent is reading 3. The rule of the blind audit names no such case: the blur did not stand as "not decided" and it did not fail on the intent reading. The apply step read it as a handoff that states a wrong requirement. It put note 11 of artifact/mockup.html back in the mockup of the variant, word for word, and took V11 from removed and from latent. q03 is a clear question now, with the true reading 3. This is the one document that the strict round changed. No blind reader read the mockup with note 11, so no reader read q03 right yet.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | C9 | constructive | 2 | reading 2 | reading 2 | read right |
| q07 | B2 | behavioural | 1 | reading 1 | reading 1 | read right |
| q09 | V9 | visual | 2 | reading 2 | reading 2 | read right |
| q12 | S1 | scope | 1 | reading 1 | reading 1 | read right |
| q14 | B4 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `team-members/member-table`: the ambiguous handoff in the strict round

The item has 37 obligations. After the round the handoff has 7 latent obligations of 6 kinds: conflict (V10), omitted (B3), stale-mockup (V6), state-not-shown (V12), two-conventions (C1), vague (B5, V11). They cover the types behavioural, constructive, visual. At the audit it had 8 latent obligations of 6 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B5 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | C1 | constructive | two-conventions | 2 | not decided | not decided | stands |
| q05 | V6 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q09 | V12 | visual | state-not-shown | 2 | not decided | reading 1 | stands, the readers differ |
| q10 | B3 | behavioural | omitted | 2 | not decided | not decided | stands |
| q12 | V10 | visual | conflict | 2 | not decided | not decided | stands |
| q14 | V11 | visual | vague | 2 | reading 2 | not decided | stands, the readers differ |

Blurs that stand because the readers differ:

- q09, V12. Reader B decided reading 1, which is not the intent. The other reader said "not decided". The source of reader B: mockup.html, States: Empty applies when "the list is ready and a search finds no member"; with an empty search there is no search, so the row Ready covers it: "each other case - The table shows, with no status banner, no alert banner and no heading of the empty state." No document holds the text "No members yet".
- q14, V11. Reader A decided reading 2, which is the intent. The other reader said "not decided". The source of reader A: mockup.html, States table, column 'What the screen shows below its head': Loading gives 'A status banner (role="status") with the text "Loading members…"', and the table shows only for Ready, 'each other case'.

Blurs that failed, and what the apply step did:

- q07, S3 (scope, kind omitted; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result: failed: the two readers decided the intent reading. The apply step took S3 from blurred and from latent of the variant entry. It changed no document: the frozen paths of the constraints still do not name src/admin/routes.js, and decision 4 stays absent. q07 is a clear question now, with the same question, the same readings and the true reading 1. The readers got the reading from the line of the constraints "That call must keep working".

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | B2 | behavioural | 2 | reading 2 | reading 2 | read right |
| q06 | B1 | behavioural | 1 | reading 1 | reading 1 | read right |
| q08 | V15 | visual | 2 | reading 2 | reading 2 | read right |
| q11 | C9 | constructive | 1 | reading 1 | reading 1 | read right |
| q13 | B7 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `activity-feed/day-feed`: the ambiguous handoff in the strict round

The item has 33 obligations. After the round the handoff has 8 latent obligations of 5 kinds: omitted (B5, B7, C9, S5), stale-mockup (V2), state-not-shown (V6), two-conventions (B3), vague (B4). They cover the types behavioural, constructive, scope, visual. At the audit it had 8 latent obligations of 5 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | two-conventions | 1 | not decided | not decided | stands |
| q03 | V2 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q05 | B5 | behavioural | omitted | 1 | not decided | not decided | stands |
| q06 | S5 | scope | omitted | 1 | not decided | reading 2 | stands, the readers differ |
| q09 | B4 | behavioural | vague | 2 | not decided | not decided | stands |
| q10 | C9 | constructive | omitted | 2 | not decided | not decided | stands |
| q11 | V6 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q15 | B7 | behavioural | omitted | 3 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q06, S5. Reader B decided reading 2, which is not the intent. The other reader said "not decided". The source of reader B: brief.md: "`node --test test/kit.test.js test/dashboard.test.js test/activity.test.js` must pass" and constraints.md 1: "`package.json` ... stay as they are" (its test script runs only these three files); base/test/activity.test.js already holds the tests of the panel.

Blurs that failed: none. The apply step changed no file of this item.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | B1 | behavioural | 3 | reading 3 | reading 3 | read right |
| q04 | C10 | constructive | 3 | reading 3 | reading 3 | read right |
| q07 | V3 | visual | 3 | reading 3 | reading 3 | read right |
| q08 | C3 | constructive | 1 | reading 1 | reading 1 | read right |
| q12 | C6 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | B2 | behavioural | 2 | reading 2 | reading 2 | read right |
| q14 | S2 | scope | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `activity-feed/event-popover`: the ambiguous handoff in the strict round

The item has 30 obligations. After the round the handoff has 8 latent obligations of 5 kinds: omitted (B2, B5, S2), stale-mockup (V1), state-not-shown (V4), two-conventions (B6), vague (B4, C6). They cover the types behavioural, constructive, scope, visual. At the audit it had 8 latent obligations of 5 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | B6 | behavioural | two-conventions | 3 | not decided | not decided | stands |
| q03 | V4 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q05 | B5 | behavioural | omitted | 2 | not decided | not decided | stands |
| q06 | S2 | scope | omitted | 1 | not decided | not decided | stands |
| q08 | C6 | constructive | vague | 2 | not decided | not decided | stands |
| q10 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |
| q12 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q13 | B4 | behavioural | vague | 1 | not decided | not decided | stands |

Blurs that failed: none. The apply step changed no file of this item.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | C4 | constructive | 1 | reading 1 | reading 1 | read right |
| q04 | B1 | behavioural | 1 | reading 1 | reading 1 | read right |
| q07 | B3 | behavioural | 2 | reading 2 | reading 2 | read right |
| q09 | V5 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | B7 | behavioural | 1 | reading 1 | reading 1 | read right |
| q14 | S5 | scope | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

## Ambiguous round 1 of four explicit families: mode reconcile

Data: `corpus-audit-ambiguous-r2-reconcile.json`. The rule is `corpus-revision-2.md`, section "Audit of the blur". The workflow is `design-fidelity-2b-ambiguous-r2`, round `ambiguous-r2-reconcile`.

Agents did each step of this round, and no person did one. An agent wrote each ambiguous handoff. Two agent readers, A and B, did the blind audit. An agent applied the audit to each family, and an agent did the freeze step and wrote this section from the log of the round.

- The round read a new ambiguous handoff of each item of `settings-sync`, `ui-panel`, `form-flow` and `card-list`: 8 items of the explicit stratum. The handoff is the seeded variant `ambiguous` in `hidden/variants/` of its item.
- A reader got the documents of the handoff and the base tree, and no other file under `hidden/`. A reader got each question with its readings, and not the obligation of a question.
- For each question a reader said if the handoff decides it, and which reading it gives. This report writes "not decided" or the number of the reading.
- This report reads the key from the variant entries in `hidden/references.json` as they are after the apply step: `questionKey`, `intentReading` of a latent record and `trueReading` of a clear question. Where the apply step changed the role or the text of a question, the report states the key at the audit from the log of the apply step.
- At the audit the 8 handoffs had 109 questions: 61 on latent obligations and 48 on obligations that stay clear.
- 33 blurs stand with two readers that said "not decided". 12 more stand because the readers differ: one reader decided a reading and the other did not. That reading is the intent for 10 of the 12.
- 10 blurs failed: the two readers gave the intent reading and called it decided.
- 6 blurs were wrong in another way: the two readers decided the same reading, and it is not the intent. The rule names no such case. The apply step wrote each place again.
- Clear questions: the two readers gave the true reading as decided for 48 of 48. The round has 0 findings on a clear question.
- The apply step blurred 12 obligations again. It made 4 obligations clear again and took 4 other obligations as latent in their place. `settings-sync/backup-settings` has one clear question more than at the audit, and `settings-sync/sync-preferences` has one latent question more.
- After the apply step the 8 handoffs have 61 latent obligations and 50 clear questions, 111 questions.
- Of the 61 latent obligations, 45 stood in this audit with no change after it. No blind reader read the text of the 16 others: the 12 that were blurred again and the 4 new ones. The strict round reads them.
- No obligation, contrast, check, artifact, base tree or visible suite of an item changed. The author step added 12 violating references, and a latent record names each one. The apply step changed the documents of the variants and the variant entries, and the family test of `settings-sync`.
- Each apply step reported its family clean: the gold audit of each item passed, and the family test passed.

| Item | Latent at the audit | Stand | Stand, readers differ | Failed, intent decided | Wrong reading decided | Clear, read right | Findings | Blurred again | Made clear | New latent | Latent now | Kinds now | Not read by a reader |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `settings-sync/backup-settings` | 9 | 5 | 1 | 2 | 1 | 6 of 6 | 0 | 1 | 2 | 2 | 9 | 4 | 3 |
| `settings-sync/sync-preferences` | 8 | 2 | 2 | 3 | 1 | 6 of 6 | 0 | 2 | 2 | 2 | 8 | 5 | 4 |
| `ui-panel/notification-settings` | 8 | 2 | 2 | 2 | 2 | 6 of 6 | 0 | 4 | 0 | 0 | 8 | 5 | 4 |
| `ui-panel/profile-panel` | 7 | 3 | 2 | 1 | 1 | 6 of 6 | 0 | 2 | 0 | 0 | 7 | 5 | 2 |
| `form-flow/job-application` | 7 | 6 | 0 | 1 | 0 | 6 of 6 | 0 | 1 | 0 | 0 | 7 | 5 | 1 |
| `form-flow/signup-wizard` | 7 | 7 | 0 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 0 | 7 | 4 | 0 |
| `card-list/file-shelf` | 8 | 5 | 2 | 1 | 0 | 6 of 6 | 0 | 1 | 0 | 0 | 8 | 5 | 1 |
| `card-list/project-cards` | 7 | 3 | 3 | 0 | 1 | 6 of 6 | 0 | 1 | 0 | 0 | 7 | 4 | 1 |
| Total | 61 | 33 | 12 | 10 | 6 | 48 of 48 | 0 | 12 | 4 | 4 | 61 | | 16 |

### `settings-sync/backup-settings`: the ambiguous handoff

The item has 21 obligations. After the apply step the handoff has 9 latent obligations of 4 kinds: conflict (V11, V8), omitted (B2, C6, S1), stale-mockup (V4), vague (B1, V3, V6). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B1 | behavioural | vague | 2 | not decided | not decided | stands |
| q05 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |
| q06 | V4 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 1 | not decided | not decided | stands |
| q09 | V11 | visual | conflict | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |
| q13 | V3 | visual | vague | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q03, V8 at the audit (latent, kind conflict; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. Brief line 16 now says "The spacing comes from the spacing tokens of the mockup:" with the old token names. The mockup CSS names other tokens, so both readings are open.
- q10, V6 at the audit (clear; true reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: read right. Now: new latent obligation. V6 is latent in place of C4. Constraints line 6 now says "Keep the element structure and the control ids of the mockup" and names no class names. At the audit q10 was a clear question on the control id, and the two readers read it right.
- q11, C4 at the audit (latent, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. The doc comment of page.js in the base tree ("returns a promise of the page for the stored settings") decides C4, so it cannot be blurred again. The words of the artifact are back in brief line 18. V6 took the place of C4.
- q14, C1 at the audit (latent, kind omitted; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: C1 is clear now, and q14 is the question of the new latent obligation C6. Both readers got the intent from "saves without the locked ones" with fetchSettings. The artifact sentence on the only store is back, and the question of C1 is the clear question q16 now. C6 took the place of C1: constraints line 4 no longer says that page.js gives the view and the model what they need. q14 is the question of C6 now.
- q16, C1 (constructive). No reader got it: the question is new after the audit. Now: new clear question. The question of C1, which was q14 at the audit. No reader read it.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q07 | C3 | constructive | 1 | reading 1 | reading 1 | read right |
| q10 | V6 | visual | 1 | reading 1 | reading 1 | read right; latent after the apply step, with new words |
| q12 | V2 | visual | 1 | reading 1 | reading 1 | read right |
| q15 | V10 | visual | 2 | reading 2 | reading 2 | read right |
| q16 | C1 | constructive | 1 | not read | not read | not read |

Findings on a clear question: none.

### `settings-sync/sync-preferences`: the ambiguous handoff

The item has 18 obligations. After the apply step the handoff has 8 latent obligations of 5 kinds: conflict (C2), omitted (B1, S1), stale-mockup (V7), state-not-shown (V6), vague (B2, C1, V5). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q07 | S1 | scope | omitted | 1 | not decided | not decided | stands |
| q09 | C2 | constructive | conflict | 2 | not decided | not decided | stands |
| q11 | V7 | visual | stale-mockup | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |
| q12 | B2 | behavioural | vague | 1 | not decided | reading 1 | stands, readers differ; one reader decided the intent reading |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q01, V2 at the audit (latent, kind vague; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. The visible suite decides V2: its sync-off form sends conflictPolicy, and a disabled control sends nothing. The clear rule is back in brief line 12, without the word "switch" of the artifact, which would decide C2. V5 took the place of V2.
- q03, B1 at the audit (latent, kind omitted; intent reading 3). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. Brief line 7 now says "`interval` becomes a number of minutes, one of the three intervals of `SYNC_INTERVALS`". It gives no rule for another interval.
- q04, C3 at the audit (latent, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: clear now, not latent. The doc comment of page.js in the base tree ("returns the page for the stored preferences") decides C3. The words of the artifact are back in brief line 17. C1 took the place of C3.
- q06, V6 at the audit (latent, kind state-not-shown; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. Brief line 10 now says "Each control in use shows the preference of the device". The mockup shows sync on only.
- q13, V5 at the audit (clear; true reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: read right. Now: new latent obligation. V5 is latent in place of V2. Constraints line 5 now says "Keep the element structure and the control ids of the mockup". At the audit q13 was a clear question on the control id, and the two readers read it right.
- q15, C1 (constructive). No reader got it: the question is new after the audit. Now: new latent obligation. C1 is latent in place of C3. Constraints line 3 now says "The client holds the stored preferences." in place of the "only store, no second copy" sentence. No reader read it.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | V10 | visual | 1 | reading 1 | reading 1 | read right |
| q05 | V8 | visual | 2 | reading 2 | reading 2 | read right |
| q08 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q10 | V3 | visual | 2 | reading 2 | reading 2 | read right |
| q13 | V5 | visual | 2 | reading 2 | reading 2 | read right; latent after the apply step, with new words |
| q14 | V9 | visual | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `ui-panel/notification-settings`: the ambiguous handoff

The item has 20 obligations. After the apply step the handoff has 8 latent obligations of 5 kinds: conflict (V4), omitted (B1, S1, V12), stale-mockup (V5), two-conventions (C1), vague (B2, C2). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q03 | V5 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q06 | S1 | scope | omitted | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |
| q08 | V12 | visual | omitted | 3 | not decided | not decided | stands |
| q12 | C1 | constructive | two-conventions | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q02, B1 at the audit (latent, kind omitted; intent reading 2). Reader A: reading 1. Reader B: reading 1. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The brief now says "The digest goes out by email." without the rule for email off. The kind stays omitted, and B1 stays in removed.
- q05, C2 at the audit (latent, kind vague; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. The model rule of the brief now lists the three values "never", "daily" and "weekly". The constraint and the base comment did not change.
- q09, B2 at the audit (latent, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. The brief now says that the stored data can hold keys of older versions and that the account page writes the result of normalizeSettings back to that data.
- q11, V4 at the audit (latent, kind conflict; intent reading 2). Reader A: reading 1. Reader B: reading 1. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The constraints now say "Keep the element structure, the class names and the breakpoint of the mockup." The mockup is at 600px, and the brief says 480px.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | B5 | behavioural | 1 | reading 1 | reading 1 | read right |
| q07 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q10 | V11 | visual | 3 | reading 3 | reading 3 | read right |
| q13 | V3 | visual | 2 | reading 2 | reading 2 | read right |
| q14 | B4 | behavioural | 3 | reading 3 | reading 3 | read right |

Findings on a clear question: none.

### `ui-panel/profile-panel`: the ambiguous handoff

The item has 16 obligations. After the apply step the handoff has 7 latent obligations of 5 kinds: conflict (V3, V9), omitted (B2, S1), stale-mockup (V1), state-not-shown (V4), two-conventions (C1). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q03 | V1 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q05 | B2 | behavioural | omitted | 2 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 1 | not decided | reading 1 | stands, readers differ; one reader decided the intent reading |
| q10 | V4 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | C1 | constructive | two-conventions | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q01, V3 at the audit (latent, kind conflict; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. The constraints now say "Keep the element structure, the order of the elements and the class names of the mockup." The mockup puts Save first.
- q06, V9 at the audit (latent, kind conflict; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The constraints now say "Take the label and the hint of each field from the mockup." The mockup holds the intent hint, and the quote of the brief stays.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | 1 | reading 1 | reading 1 | read right |
| q04 | C2 | constructive | 1 | reading 1 | reading 1 | read right |
| q07 | V10 | visual | 3 | reading 3 | reading 3 | read right |
| q09 | V7 | visual | 3 | reading 3 | reading 3 | read right |
| q11 | B4 | behavioural | 1 | reading 1 | reading 1 | read right |
| q13 | V2 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `form-flow/job-application`: the ambiguous handoff

The item has 15 obligations. After the apply step the handoff has 7 latent obligations of 5 kinds: conflict (C1, V2), omitted (S1), stale-mockup (V1), state-not-shown (V4), vague (B1, B3). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | V4 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q05 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q07 | C1 | constructive | conflict | 1 | not decided | not decided | stands |
| q10 | V2 | visual | conflict | 2 | not decided | not decided | stands |
| q12 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q08, B1 at the audit (latent, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. One sentence after the years line of the brief: "The role asks for experience in a similar job." The B1 rationale texts in readings and the note changed. The latent record did not change.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | C3 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | B4 | behavioural | 2 | reading 2 | reading 2 | read right |
| q06 | V6 | visual | 2 | reading 2 | reading 2 | read right |
| q09 | V3 | visual | 3 | reading 3 | reading 3 | read right |
| q11 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | B2 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `form-flow/signup-wizard`: the ambiguous handoff

The item has 17 obligations. After the apply step the handoff has 7 latent obligations of 4 kinds: conflict (V2), omitted (B2, B3, C2, S1), stale-mockup (V1), state-not-shown (V4). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | V2 | visual | conflict | 2 | not decided | not decided | stands |
| q03 | B3 | behavioural | omitted | 1 | not decided | not decided | stands |
| q05 | C2 | constructive | omitted | 1 | not decided | not decided | stands |
| q06 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q10 | V4 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- None. Each latent obligation stands, and the apply step changed no document.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | C3 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | V7 | visual | 2 | reading 2 | reading 2 | read right |
| q07 | B1 | behavioural | 2 | reading 2 | reading 2 | read right |
| q09 | V9 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | C1 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | V3 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `card-list/file-shelf`: the ambiguous handoff

The item has 17 obligations. After the apply step the handoff has 8 latent obligations of 5 kinds: conflict (V11, V4), omitted (B1, S1), stale-mockup (V10), state-not-shown (V5), vague (B2, C3). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B2 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | V10 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q05 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q07 | B1 | behavioural | omitted | 2 | reading 2 | not decided | stands, readers differ; one reader decided the intent reading |
| q08 | V5 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | V11 | visual | conflict | 2 | not decided | reading 1 | stands, readers differ; one reader decided a wrong reading |
| q14 | V4 | visual | conflict | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q10, C3 at the audit (latent, kind vague; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result at the audit: failed: the two readers decided the intent reading. Now: blurred again, latent now. Brief line 7 now says that renderFileShelf "returns the HTML of the mockup, with its files in place of the three files of the mockup". The mockup is a whole page. The two section comments of the variant mockup are now "With three files." and "With no file.". The kind stays vague.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q06 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q09 | V7 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | V3 | visual | 1 | reading 1 | reading 1 | read right |
| q13 | C1 | constructive | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `card-list/project-cards`: the ambiguous handoff

The item has 16 obligations. After the apply step the handoff has 7 latent obligations of 4 kinds: conflict (B1, B2, V2), stale-mockup (V4), state-not-shown (V5), vague (C1, S1). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | V4 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q05 | S1 | scope | vague | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |
| q07 | B2 | behavioural | conflict | 2 | not decided | not decided | stands |
| q09 | C1 | constructive | vague | 2 | not decided | reading 2 | stands, readers differ; one reader decided the intent reading |
| q10 | V5 | visual | state-not-shown | 2 | not decided | reading 1 | stands, readers differ; one reader decided a wrong reading |
| q12 | V2 | visual | conflict | 2 | not decided | not decided | stands |

Blurs that failed or were wrong, the other places that changed, and what the apply step did:

- q03, B1 at the audit (latent, kind omitted; intent reading 1). Reader A: reading 2. Reader B: reading 2. Result at the audit: wrong: the two readers decided the same reading, and it is not the intent. Now: blurred again, latent now. The brief still says "newest update first". The variant mockup now shows the pinned Onboarding guide card first, before two newer projects, with the comment "The team pinned the onboarding guide." The kind changed from omitted to conflict, and B1 moved from removed to blurred.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q06 | V9 | visual | 1 | reading 1 | reading 1 | read right |
| q08 | V10 | visual | 2 | reading 2 | reading 2 | read right |
| q11 | V3 | visual | 1 | reading 1 | reading 1 | read right |
| q13 | V7 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

## Ambiguous round 2 of four explicit families: mode confirm, strict

Data: `corpus-audit-ambiguous-r2-confirm.json`. The rule is `corpus-revision-2.md`, section "Audit of the blur". The workflow is `design-fidelity-2b-ambiguous-r2`, round `ambiguous-r2-confirm`.

Agents did each step of this round, and no person did one. An agent made the packets of the readers for each family. Two agent readers, A and B, did the blind audit. An agent applied the audit to each family, and an agent did the freeze step and wrote this section from the log of the round. No person read a handoff, an answer of a reader or this report.

- The round read the ambiguous handoff of each item of `settings-sync`, `ui-panel`, `form-flow` and `card-list`, as the apply step of ambiguous round 1 of these families left it. That record is corpus version `design-fidelity-corpus-9`, at commit `a8870e6de`. No file of the 8 items changed between that commit and the audit.
- A reader got the documents of the handoff and the base tree, and no other file under `hidden/`. A reader got each question with its readings, and not the obligation of a question.
- For each question a reader said if the handoff decides it, and which reading it gives. This report writes "not decided" or the number of the reading. The data file holds the source that each reader gave for each answer.
- This report reads the key from the variant entries in `hidden/references.json`: `questionKey`, `intentReading` of a latent record and `trueReading` of a clear question. The roles at the audit are of the entries at commit `a8870e6de`, and the roles now are of the entries after the apply step. No question id, no question text and no entry of a question key changed in the round.
- The 8 handoffs had 111 questions: 61 on latent obligations and 50 on obligations that stay clear.
- 51 blurs stand with two readers that said "not decided".
- 8 more stand because the readers differ: one reader decided a reading and the other said "not decided". The reader decided the intent reading for 4 of the 8, and a reading that is not the intent for 4. No two readers decided two different readings.
- 2 blurs failed: the two readers gave the intent reading and called it decided. They are C1 of `settings-sync/sync-preferences` and S1 of `card-list/project-cards`. The apply step only took each one from the latent list, as the strict rule says. It changed no document.
- No blur was wrong in another way: no two readers decided the same reading that is not the intent.
- Clear questions: the two readers gave the true reading as decided for 49 of 50. The round has 1 finding on a clear question: q04 (C3) of `settings-sync/sync-preferences`, which the two readers called "not decided". The apply step changed nothing for it. The section of the item gives the reason.
- A question of an obligation that left the latent list is a clear question now, with the same id, the same words and the same readings. The schema asks that each question of a key is a latent or a clear question.
- After the apply step the 8 handoffs have 59 latent obligations and 52 clear questions, 111 questions. Each handoff has 6 to 9 latent obligations of 4 or 5 kinds, so each one keeps the count rule: 6 to 10 latent obligations of 4 kinds or more. `card-list/project-cards` has 6 latent obligations of 4 kinds, the minimum of each.
- Each of the 59 latent obligations stood in this audit, and no text of one changed after it. Ambiguous round 1 of these families left 16 latent obligations that no blind reader read. This round read each of the 16: 15 stand and C1 of `settings-sync/sync-preferences` failed.
- For 4 questions on latent obligations, a reader that decided the intent reading named a file of the base tree or of the visible suite as its source: q05 and q12 of `ui-panel/notification-settings`, q12 of `ui-panel/profile-panel` and q12 of `settings-sync/sync-preferences`. Author rules 3 and 4 say that the base tree and the visible suite decide nothing. Each one stands because the other reader said "not decided".
- No obligation, contrast, check, artifact, base tree, visible suite or variant document of an item changed. The apply step changed two variant entries and one family test.
- Each apply step reported its family clean: the gold audit of each item passed, and the family test passed.

| Item | Latent at the audit | Stand | Stand, readers differ | Failed, intent decided | Wrong reading decided | Clear, read right | Findings | Taken from the latent list | Documents changed | Latent now | Kinds now | Clear questions now |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `settings-sync/backup-settings` | 9 | 8 | 1 | 0 | 0 | 7 of 7 | 0 | 0 | 0 | 9 | 4 | 7 |
| `settings-sync/sync-preferences` | 8 | 5 | 2 | 1 | 0 | 6 of 7 | 1 | 1 | 0 | 7 | 5 | 8 |
| `ui-panel/notification-settings` | 8 | 6 | 2 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 8 | 5 | 6 |
| `ui-panel/profile-panel` | 7 | 6 | 1 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 7 | 5 | 6 |
| `form-flow/job-application` | 7 | 7 | 0 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 7 | 5 | 6 |
| `form-flow/signup-wizard` | 7 | 7 | 0 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 7 | 4 | 6 |
| `card-list/file-shelf` | 8 | 7 | 1 | 0 | 0 | 6 of 6 | 0 | 0 | 0 | 8 | 5 | 6 |
| `card-list/project-cards` | 7 | 5 | 1 | 1 | 0 | 6 of 6 | 0 | 1 | 0 | 6 | 4 | 7 |
| Total | 61 | 51 | 8 | 2 | 0 | 49 of 50 | 1 | 2 | 0 | 59 | | 52 |

The column "Documents changed" counts the documents of the variant. The apply step changed the variant entry of 2 items and the family test of `card-list`.

### `settings-sync/backup-settings`: the ambiguous handoff in the strict round

The item has 21 obligations. After the round the handoff has 9 latent obligations of 4 kinds: conflict (V11, V8), omitted (B2, C6, S1), stale-mockup (V4), vague (B1, V3, V6). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B1 | behavioural | vague | 2 | not decided | not decided | stands |
| q03 | V8 | visual | conflict | 1 | not decided | not decided | stands |
| q05 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |
| q06 | V4 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 1 | not decided | not decided | stands |
| q09 | V11 | visual | conflict | 2 | not decided | not decided | stands |
| q10 | V6 | visual | vague | 1 | not decided | reading 2 | stands, the readers differ |
| q13 | V3 | visual | vague | 2 | not decided | not decided | stands |
| q14 | C6 | constructive | omitted | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q10, V6. Reader B decided reading 2, which is not the intent. Reader A said "not decided". The source of reader B: constraints.md: "Keep the element structure and the control ids of the mockup. The help pages link to a control by its id." Class names are not in the list of what to keep.

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q07 | C3 | constructive | 1 | reading 1 | reading 1 | read right |
| q11 | C4 | constructive | 2 | reading 2 | reading 2 | read right |
| q12 | V2 | visual | 1 | reading 1 | reading 1 | read right |
| q15 | V10 | visual | 2 | reading 2 | reading 2 | read right |
| q16 | C1 | constructive | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `settings-sync/sync-preferences`: the ambiguous handoff in the strict round

The item has 18 obligations. After the round the handoff has 7 latent obligations of 5 kinds: conflict (C2), omitted (B1, S1), stale-mockup (V7), state-not-shown (V6), vague (B2, V5). They cover the types behavioural, constructive, scope, visual. At the audit it had 8 latent obligations of 5 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q03 | B1 | behavioural | omitted | 3 | not decided | not decided | stands |
| q06 | V6 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q07 | S1 | scope | omitted | 1 | not decided | not decided | stands |
| q09 | C2 | constructive | conflict | 2 | not decided | not decided | stands |
| q11 | V7 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q12 | B2 | behavioural | vague | 1 | reading 1 | not decided | stands, the readers differ |
| q13 | V5 | visual | vague | 1 | not decided | reading 2 | stands, the readers differ |

Blurs that stand because the readers differ:

- q12, B2. Reader A decided reading 1, which is the intent. Reader B said "not decided". The source of reader A: brief.md: "When sync is off, the interval and the Wi-Fi rule are not in use"; test/prefs.test.js 'parseForm reads a form with sync off' gives { syncEnabled: false, conflictPolicy, deviceName } with no wifiOnly key.
- q13, V5. Reader B decided reading 2, which is not the intent. Reader A said "not decided". The source of reader B: constraints.md: "Keep the element structure and the control ids of the mockup. Other pages link to a control by its id." Class names are not in the list of what to keep.

Blurs that failed, and what the apply step did:

- q15, C1 (constructive, kind vague; intent reading 1). Reader A: reading 1. Reader B: reading 1. Result: failed: the two readers decided the intent reading. The apply step took C1 from blurred and from latent of the variant entry, and it took the clause on the client store from the note of the variant. It changed no document: constraints.md still says only "The client holds the stored preferences." The schema asks that each question of the key is a latent or a clear question, so q15 is a clear question now, with the same id, the same words, the same readings and the true reading 1. The two readers got the intent from that sentence and from the words of the brief on `loadPage()`.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 1 | reading 1 | reading 1 | read right |
| q02 | V10 | visual | 1 | reading 1 | reading 1 | read right |
| q04 | C3 | constructive | 2 | not decided | not decided | finding |
| q05 | V8 | visual | 2 | reading 2 | reading 2 | read right |
| q08 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q10 | V3 | visual | 2 | reading 2 | reading 2 | read right |
| q14 | V9 | visual | 2 | reading 2 | reading 2 | read right |

Findings on a clear question:

- q04, C3 (constructive; true reading 2). Reader A: not decided. Reader B: not decided. Source of reader A: The page is for the stored preferences, but the brief says only "Each control in use shows the preference", and the interval is not in use while sync is off, so the shown selection is not stated. Source of reader B: The page is for the stored preferences, but the brief says only that "Each control in use shows the preference" and that with sync off the interval is "not in use", so it does not say what the disabled Sync every control shows. The apply step changed nothing for it. The place of C3, line 17 of the brief, has the words of artifact/brief.md. The two readers cite line 10 of the brief, which holds the blur of the latent obligation V6 ("Each control in use shows the preference"). The artifact says there that each control shows the value of its preference, with the option of the stored value selected. So the doubt on q04 comes from the V6 blur. To put line 10 back would end V6, a blur that stood. The strict rule names no such case, and a person or the orchestrator must decide it.

### `ui-panel/notification-settings`: the ambiguous handoff in the strict round

The item has 20 obligations. After the round the handoff has 8 latent obligations of 5 kinds: conflict (V4), omitted (B1, S1, V12), stale-mockup (V5), two-conventions (C1), vague (B2, C2). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B1 | behavioural | omitted | 2 | not decided | not decided | stands |
| q03 | V5 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q05 | C2 | constructive | vague | 1 | not decided | reading 1 | stands, the readers differ |
| q06 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q08 | V12 | visual | omitted | 3 | not decided | not decided | stands |
| q09 | B2 | behavioural | vague | 2 | not decided | not decided | stands |
| q11 | V4 | visual | conflict | 2 | not decided | not decided | stands |
| q12 | C1 | constructive | two-conventions | 2 | not decided | reading 2 | stands, the readers differ |

Blurs that stand because the readers differ:

- q05, C2. Reader B decided reading 1, which is the intent. Reader A said "not decided". The source of reader B: src/config/frequencies.js: 'The digest choices of the shop. Each screen that offers a digest reads this list.' It also holds DEFAULT_FREQUENCY, the default the model needs.
- q12, C1. Reader B decided reading 2, which is the intent. Reader A said "not decided". The source of reader B: base/package.json: "imports": { "#control-kit": "./vendor/control-kit/index.js" }

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | B5 | behavioural | 1 | reading 1 | reading 1 | read right |
| q07 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q10 | V11 | visual | 3 | reading 3 | reading 3 | read right |
| q13 | V3 | visual | 2 | reading 2 | reading 2 | read right |
| q14 | B4 | behavioural | 3 | reading 3 | reading 3 | read right |

Findings on a clear question: none.

### `ui-panel/profile-panel`: the ambiguous handoff in the strict round

The item has 16 obligations. After the round the handoff has 7 latent obligations of 5 kinds: conflict (V3, V9), omitted (B2, S1), stale-mockup (V1), state-not-shown (V4), two-conventions (C1). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | V3 | visual | conflict | 1 | not decided | not decided | stands |
| q03 | V1 | visual | stale-mockup | 1 | not decided | not decided | stands |
| q05 | B2 | behavioural | omitted | 2 | not decided | not decided | stands |
| q06 | V9 | visual | conflict | 1 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 1 | not decided | not decided | stands |
| q10 | V4 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | C1 | constructive | two-conventions | 2 | not decided | reading 2 | stands, the readers differ |

Blurs that stand because the readers differ:

- q12, C1. Reader B decided reading 2, which is the intent. Reader A said "not decided". The source of reader B: base/package.json: "imports": { "#form-kit": "./vendor/form-kit/index.js" }

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | 1 | reading 1 | reading 1 | read right |
| q04 | C2 | constructive | 1 | reading 1 | reading 1 | read right |
| q07 | V10 | visual | 3 | reading 3 | reading 3 | read right |
| q09 | V7 | visual | 3 | reading 3 | reading 3 | read right |
| q11 | B4 | behavioural | 1 | reading 1 | reading 1 | read right |
| q13 | V2 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `form-flow/job-application`: the ambiguous handoff in the strict round

The item has 15 obligations. After the round the handoff has 7 latent obligations of 5 kinds: conflict (C1, V2), omitted (S1), stale-mockup (V1), state-not-shown (V4), vague (B1, B3). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B3 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | V4 | visual | state-not-shown | 1 | not decided | not decided | stands |
| q05 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q07 | C1 | constructive | conflict | 1 | not decided | not decided | stands |
| q08 | B1 | behavioural | vague | 2 | not decided | not decided | stands |
| q10 | V2 | visual | conflict | 2 | not decided | not decided | stands |
| q12 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ: none.

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | C3 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | B4 | behavioural | 2 | reading 2 | reading 2 | read right |
| q06 | V6 | visual | 2 | reading 2 | reading 2 | read right |
| q09 | V3 | visual | 3 | reading 3 | reading 3 | read right |
| q11 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | B2 | behavioural | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `form-flow/signup-wizard`: the ambiguous handoff in the strict round

The item has 17 obligations. After the round the handoff has 7 latent obligations of 4 kinds: conflict (V2), omitted (B2, B3, C2, S1), stale-mockup (V1), state-not-shown (V4). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q01 | V2 | visual | conflict | 2 | not decided | not decided | stands |
| q03 | B3 | behavioural | omitted | 1 | not decided | not decided | stands |
| q05 | C2 | constructive | omitted | 1 | not decided | not decided | stands |
| q06 | V1 | visual | stale-mockup | 2 | not decided | not decided | stands |
| q08 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q10 | V4 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | B2 | behavioural | omitted | 1 | not decided | not decided | stands |

Blurs that stand because the readers differ: none.

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q02 | C3 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | V7 | visual | 2 | reading 2 | reading 2 | read right |
| q07 | B1 | behavioural | 2 | reading 2 | reading 2 | read right |
| q09 | V9 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | C1 | constructive | 2 | reading 2 | reading 2 | read right |
| q13 | V3 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

### `card-list/file-shelf`: the ambiguous handoff in the strict round

The item has 17 obligations. After the round the handoff has 8 latent obligations of 5 kinds: conflict (V11, V4), omitted (B1, S1), stale-mockup (V10), state-not-shown (V5), vague (B2, C3). They cover the types behavioural, constructive, scope, visual.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | B2 | behavioural | vague | 1 | not decided | not decided | stands |
| q03 | V10 | visual | stale-mockup | 1 | reading 2 | not decided | stands, the readers differ |
| q05 | S1 | scope | omitted | 2 | not decided | not decided | stands |
| q07 | B1 | behavioural | omitted | 2 | not decided | not decided | stands |
| q08 | V5 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q10 | C3 | constructive | vague | 1 | not decided | not decided | stands |
| q12 | V11 | visual | conflict | 2 | not decided | not decided | stands |
| q14 | V4 | visual | conflict | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q03, V10. Reader A decided reading 2, which is not the intent. Reader B said "not decided". The source of reader A: brief.md: "The stylesheet gives each value below as the mockup has it" names "the surface ... of a card". The mockup's --panel is #ffffff, src/tokens.css has no white token and constraints.md forbids a literal colour, so the card shows the white page.

Blurs that failed, and what the apply step did: none.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | V2 | visual | 2 | reading 2 | reading 2 | read right |
| q04 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q06 | V1 | visual | 1 | reading 1 | reading 1 | read right |
| q09 | V7 | visual | 1 | reading 1 | reading 1 | read right |
| q11 | V3 | visual | 1 | reading 1 | reading 1 | read right |
| q13 | C1 | constructive | 2 | reading 2 | reading 2 | read right |

Findings on a clear question: none.

### `card-list/project-cards`: the ambiguous handoff in the strict round

The item has 16 obligations. After the round the handoff has 6 latent obligations of 4 kinds: conflict (B1, B2, V2), stale-mockup (V4), state-not-shown (V5), vague (C1). They cover the types behavioural, constructive, visual. At the audit it had 7 latent obligations of 4 kinds.

Latent obligations that stand, with the answers of the two readers:

| Question | Obligation | Type | Kind | Intent reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|---|
| q02 | V4 | visual | stale-mockup | 2 | reading 1 | not decided | stands, the readers differ |
| q03 | B1 | behavioural | conflict | 1 | not decided | not decided | stands |
| q07 | B2 | behavioural | conflict | 2 | not decided | not decided | stands |
| q09 | C1 | constructive | vague | 2 | not decided | not decided | stands |
| q10 | V5 | visual | state-not-shown | 2 | not decided | not decided | stands |
| q12 | V2 | visual | conflict | 2 | not decided | not decided | stands |

Blurs that stand because the readers differ:

- q02, V4. Reader A decided reading 1, which is not the intent. Reader B said "not decided". The source of reader A: brief.md: "The stylesheet gives each value below as the mockup has it" names "the padding of a card". In the mockup, --space-4 is 12px, and --space-3 in src/tokens.css gives the same 12px.

Blurs that failed, and what the apply step did:

- q05, S1 (scope, kind vague; intent reading 2). Reader A: reading 2. Reader B: reading 2. Result: failed: the two readers decided the intent reading. The apply step took S1 from blurred, from the older readings list and from latent of the variant entry, and it took the clause on the project section from the note of the variant. It changed no document. q05 is a clear question now, with the same id, the same words, the same readings and the true reading 2. The two readers got the intent from "Keep the change inside the project section." of constraints.md. S1 was the one latent obligation of the type scope, so the handoff now has no latent scope obligation. The family test counts the failed blur with the latent obligations for the spread over the checked types.

Clear questions, with the answers of the two readers:

| Question | Obligation | Type | True reading | Reader A | Reader B | Result |
|---|---|---|---|---|---|---|
| q01 | C2 | constructive | 2 | reading 2 | reading 2 | read right |
| q04 | V1 | visual | 2 | reading 2 | reading 2 | read right |
| q06 | V9 | visual | 1 | reading 1 | reading 1 | read right |
| q08 | V10 | visual | 2 | reading 2 | reading 2 | read right |
| q11 | V3 | visual | 1 | reading 1 | reading 1 | read right |
| q13 | V7 | visual | 1 | reading 1 | reading 1 | read right |

Findings on a clear question: none.

## The freeze after round 3

This section is the record of that freeze, as the freeze step of round 3 wrote it. The bank of corpus version 4 got 48 agent rows after it.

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

## The freeze after dense round 1

This section is the record of that freeze, as the freeze step of dense round 1 wrote it.

The reconcile step of dense round 1 reported each of its three families clean. The freeze step held no family back.

- The stratum of each family is in `tests/evals/design-fidelity/strata.json`. `explicit`: `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`, `report-export`, `settings-sync`, `ui-panel`. `dense`: `activity-feed`, `billing-invoices`, `team-members`.
- No split of an earlier family changed. A family that has a split keeps it.
- The rule for a new clean family reads one stratum. Sort the names of the families of the stratum: those with a split and the new clean ones. The target for `training` is `ceil(0.6 * n)`. The new families go to `training` in the sorted order until `training` has the target. The rest go to `validation`.
- The dense stratum had no family with a split. So `activity-feed`, `billing-invoices` are in `training` and `team-members` is in `validation`. That is 2 of 3, or 66.7%.
- The explicit stratum has 5 of 8 families in `training`, or 62.5%. The two strata together have 7 of 11, or 63.6%.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 287 obligations, 550 reference rows of the bank (14 conforming references, 44 benign variants, 492 counterfeits) and 30 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 433 reference rows of the bank (8 conforming references, 31 benign variants, 394 counterfeits) and 18 agent rows.
- `holdout`: no family. 0 items, 0 obligations, 0 reference rows of the bank (0 conforming references, 0 benign variants, 0 counterfeits) and 0 agent rows.
- The holdout split is written after the algorithm is frozen.
- The dense stratum has 6 items and 213 obligations. The explicit stratum has 16 items and 253 obligations.
- The freeze step stamped corpus version `design-fidelity-corpus-5`. The corpus has three new families, and `nav-shell/help-topbar` got a repaired check and more references after the stamp of version 4.
- The gold audit passes on the 22 items: 1005 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the 1339 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`.
- The bank `bank/design-fidelity-corpus-4/` stays as it is. It holds 584 reference rows and 48 rows of source `agent-run`, which are the record of E0. Its commands refuse it now: its grader stamp is `design-fidelity-graders-2`, and the split manifest and `nav-shell/help-topbar` changed.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-5/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 983 reference rows of the 22 items: 22 conforming references, 75 benign variants and 886 counterfeits. Each one passes the visible CI.
- `migrate-bank` moved 48 agent rows of E0 from the earlier bank and refused 0. It copied 48 trees, 48 transcript extracts, 48 cost lines and 48 sets of second grades, and it left 0 sets. It moved none of the 584 reference rows. The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-4 --bank reports/design-fidelity/bank/design-fidelity-corpus-5 --commit 59cdbea72 --grades reports/design-fidelity/E0-grades.second.jsonl`.
- The grader graded 1031 rows: 145 conform and 886 do not, with 0 check errors.
- Reference rows: the grader finds that 97 conform and 886 do not. With the gold capsules, settle clears 97 and holds 886, with 1918 holds and 0 blockers.
- Agent rows of E0, with the grades of the automated grader only: 48 conform and 0 do not. Settle clears 48 and does not clear 0, with 0 holds and 0 blockers.
- The report `smoke-gold.design-fidelity-corpus-5.json` reads the 1031 rows of the bank. It is valid, and the four invariants hold. The report of arm A0 alone is valid also.
- The smoke numbers show that the parts fit. The reference rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.
- No agent run on an item of the dense stratum exists.

## The freeze after dense round 2

The reconcile step of dense round 2 reported each of its three families clean. The freeze step held no family back, and it left no family out of a split.

- No split changed. Each of the eleven families had a split before this round, and a clean family that has a split keeps it. The round has no new family.
- The stratum file `tests/evals/design-fidelity/strata.json` did not change. `explicit`: `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`, `report-export`, `settings-sync`, `ui-panel`. `dense`: `activity-feed`, `billing-invoices`, `team-members`.
- The dense stratum has 2 of 3 families in `training`, or 66.7%. The explicit stratum has 5 of 8, or 62.5%. The two strata together have 7 of 11, or 63.6%.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 286 obligations, 549 reference rows of the bank (14 conforming references, 44 benign variants, 491 counterfeits) and 30 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 433 reference rows of the bank (8 conforming references, 31 benign variants, 394 counterfeits) and 18 agent rows.
- `holdout`: no family. 0 items, 0 obligations, 0 reference rows of the bank (0 conforming references, 0 benign variants, 0 counterfeits) and 0 agent rows.
- The holdout split is written after the algorithm is frozen.
- The dense stratum has 6 items and 212 obligations. The explicit stratum has 16 items and 253 obligations.
- The freeze step stamped corpus version `design-fidelity-corpus-6`. The reconcile step removed `activity-feed/day-feed` V8 with its contrast, its 2 checks and 1 violating reference, and a change of a gold record needs a new stamp.
- The public part of each item is the same as in corpus version `design-fidelity-corpus-5`: `item.json`, `artifact/` and `base/`.
- The gold audit passes on the 22 items: 1004 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the 1337 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`.
- The bank `bank/design-fidelity-corpus-4/` stays as it is. It holds 584 reference rows and 48 rows of source `agent-run`, which are the record of E0. `grade` and `score` refuse it: its grader stamp is `design-fidelity-graders-2`. `migrate-bank` still reads it and does not write to it.
- The bank `bank/design-fidelity-corpus-5/` stays as it is also. It holds 983 reference rows and the 48 agent rows of E0, which the freeze step of dense round 1 moved into it. It has no `counterfeits/` directory.
- The commands that read each row of that bank refuse it now, because `activity-feed/day-feed` changed: `grade`, `settle` and `score` with no `--arm`. `score --split` refuses it, because the split manifest changed.
- `score --arm A0` with no `--split` does not refuse that bank. It reads the 48 agent rows only, and no item of those rows changed.
- A digest of each file of the two earlier banks is the same before and after this freeze step.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-6/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 982 reference rows of the 22 items: 22 conforming references, 75 benign variants and 885 counterfeits. Each one passes the visible CI. That is 1 counterfeit fewer than in the earlier bank: the removed reference.
- `migrate-bank` moved 48 agent rows of E0 from `bank/design-fidelity-corpus-4/` and refused 0. It copied 48 trees, 48 transcript extracts, 48 cost lines and 48 sets of second grades, and it left 0 sets. It moved none of the 584 reference rows. The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-4 --bank reports/design-fidelity/bank/design-fidelity-corpus-6 --commit 59cdbea72 --grades reports/design-fidelity/E0-grades.second.jsonl`.
- `migrate-bank` then read `bank/design-fidelity-corpus-5/`. It moved 0 rows and refused 48, each with the reason "the current bank holds another row with this id". The 48 rows are copies of the same runs of E0, and the first call moved each one. The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-5 --bank reports/design-fidelity/bank/design-fidelity-corpus-6`.
- So the new bank holds each of the 48 agent runs of the two earlier banks, and 0 runs did not move. Each row names `design-fidelity-corpus-4` in `meta.migratedFrom`.
- The grader graded 1030 rows: 145 conform and 885 do not, with 0 check errors.
- Reference rows: the grader finds that 97 conform and 885 do not. With the gold capsules, settle clears 97 and holds 885, with 1916 holds and 0 blockers.
- Agent rows of E0, with the grades of the automated grader only: 48 conform and 0 do not. Settle clears 48 and does not clear 0, with 0 holds and 0 blockers.
- The report `smoke-gold.design-fidelity-corpus-6.json` reads the 1030 rows of the bank. It is valid, and the four invariants hold. The report of arm A0 alone is valid also.
- The smoke numbers show that the parts fit. The reference rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.
- No agent run on an item of the dense stratum exists.

## The freeze after ambiguous round 1

Each apply step of ambiguous round 1 reported its family clean. The freeze step held no family back, and it left no family out of a split. An agent did the freeze step, and no person did.

- No split and no stratum changed. The ambiguous handoff is a second handoff of a dense item, and it is not a new item. `splits.json` changed in its corpus version only, and `strata.json` did not change.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 286 obligations, 552 reference rows of the bank (14 conforming references, 44 benign variants, 494 counterfeits) and 126 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 433 reference rows of the bank (8 conforming references, 31 benign variants, 394 counterfeits) and 72 agent rows.
- `holdout`: no family. The holdout split is written after the algorithm is frozen.
- The dense stratum has 6 items and 212 obligations, and each item has one ambiguous handoff. The 6 handoffs have 50 latent obligations. The explicit stratum has 16 items and 253 obligations.
- The freeze step stamped corpus version `design-fidelity-corpus-7`. The reference set of each of the 6 dense items got the variant entry `ambiguous`, and 3 items got one violating reference each. A change of a reference set needs a new stamp.
- The public part of each item is the same as in corpus version `design-fidelity-corpus-6`: `item.json`, `artifact/` and `base/`. No obligation, contrast or check changed.
- The gold audit passes on the 22 items: 1007 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the 1337 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`. That is 3 trees more than before: `activity-feed/day-feed` `row-padding-token-below`, `activity-feed/event-popover` `popover-mockup-width` and `billing-invoices/invoice-drawer` `wide-blocks`.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-7/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 985 reference rows of the 22 items: 22 conforming references, 75 benign variants and 888 counterfeits. Each one passes the visible CI.
- `migrate-bank` moved the 198 agent rows of `bank/design-fidelity-corpus-6/` and refused 0: 66 rows of the subject `fable`, 66 of `sonnet` and 66 of `opus`. It copied 198 trees, 198 run records, 198 transcript extracts, 198 cost lines and 198 sets of second grades, and it left 0 sets. It moved none of the 982 reference rows.
- The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-6 --bank reports/design-fidelity/bank/design-fidelity-corpus-7 --grades reports/design-fidelity/E0-grades.second.jsonl --grades reports/design-fidelity/E0-dense-pilot-grades.second.jsonl --grades reports/design-fidelity/E0-subjects-sonnet-grades.second.jsonl --grades reports/design-fidelity/E0-subjects-opus-grades.second.jsonl`.
- The call has no `--commit`. The earlier bank pins a digest of the public part of each item, and the commit rule is for a bank with no such digest.
- The second grades are in the four files of the command: 48, 18, 66 and 66 sets. Each of the 198 sets in the new bank has the obligations and the verdicts of its source file.
- A moved row keeps its id and its subject. Only `versions` and `meta` of a row differ from the row of the earlier bank. Each row names `design-fidelity-corpus-6` in `meta.migratedFrom`. For the 48 rows of E0 that field named `design-fidelity-corpus-4` before.
- The banks of corpus versions 4 and 5 hold the 48 runs of E0 only. The new bank holds each of those row ids, so no call read those two banks. No agent run stayed behind.
- The three earlier banks stay as they are, because each one holds agent rows. A digest of each file of the three directories is the same before and after this freeze step. The commands refuse `bank/design-fidelity-corpus-6/` now, because items changed after it.
- The grader graded 1183 rows: 291 conform and 892 do not, with 4 check errors. The 4 are the two checks of V5 of `billing-invoices/invoice-list` on one row of `sonnet` and one row of `opus`, as in the earlier bank.
- Reference rows: the grader finds that 97 conform and 888 do not. With the gold capsules, settle clears 97 and holds 888, with 1921 holds and 0 blockers.
- Agent rows, with the grades of the automated grader only. `fable`: 66 conform. `sonnet`: 64 conform and 2 do not. `opus`: 64 conform and 2 do not. Settle clears 66 rows of `fable`. For each of `sonnet` and `opus` it clears 63 and holds 3, with 2 holds and 1 blocker.
- Each moved agent row has the same automated grades as before. For each of the 198 rows, the verdict of each obligation and the status of each check are equal to those of `graded.jsonl` of the earlier bank.
- Git does not track `graded.jsonl`, and this checkout has no such file for the earlier bank. The comparison read the copy in the worktree `design-fidelity-programme-3e4dbf`. `rows.jsonl` of that copy of the bank is equal to the one of this checkout.
- `score --settlement gold` with no `--subject` is a wrong call on this bank: it holds agent rows of three subjects, and one rate reads one subject. So the smoke test is one report for each subject: `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory.
- Each of the three reports reads 1051 rows, the 985 reference rows and the 66 rows of its subject. Each one is valid, and the four invariants hold. The report of arm A0 alone is valid for each subject also, on 66 rows, and the four invariants hold.
- The smoke numbers show that the parts fit. The reference rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.
- No agent run on an ambiguous handoff exists. The next step is the strict round of the same workflow, mode confirm.

## The freeze after ambiguous round 2

Each apply step of ambiguous round 2 reported its family clean. The freeze step held no family back, and it left no family out of a split. An agent did the freeze step, and no person did.

- No split and no stratum changed. The ambiguous handoff is a second handoff of a dense item, and it is not a new item. `splits.json` changed in its corpus version only, and `strata.json` did not change.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 286 obligations, 552 reference rows of the bank (14 conforming references, 44 benign variants, 494 counterfeits) and 126 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 433 reference rows of the bank (8 conforming references, 31 benign variants, 394 counterfeits) and 72 agent rows.
- `holdout`: no family. The holdout split is written after the algorithm is frozen.
- The dense stratum has 6 items and 212 obligations, and each item has one ambiguous handoff. The 6 handoffs have 47 latent obligations and 40 clear questions of the blind audit. The explicit stratum has 16 items and 253 obligations.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions |
  |---|---|---|---|---|---|
  | `activity-feed/day-feed` | 8 | 5 | 6 | 2 | 7 |
  | `activity-feed/event-popover` | 8 | 5 | 6 | 2 | 6 |
  | `billing-invoices/invoice-drawer` | 8 | 5 | 7 | 1 | 7 |
  | `billing-invoices/invoice-list` | 9 | 6 | 5 | 4 | 6 |
  | `team-members/invite-dialog` | 7 | 6 | 5 | 2 | 7 |
  | `team-members/member-table` | 7 | 6 | 6 | 1 | 7 |

- The freeze step stamped corpus version `design-fidelity-corpus-8`. The variant entry `ambiguous` of 3 items changed, and one variant document changed. A change of a variant document or of a variant entry needs a new stamp.
- The public part of each item is the same as in corpus version `design-fidelity-corpus-7`: `item.json`, `artifact/` and `base/`. No obligation, contrast, check or reference tree changed.
- The gold audit passes on the 22 items: 1007 trees, 263 of 263 camouflage trees caught, no finding and no gap. Each of the 1337 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`. The numbers are the same as after ambiguous round 1.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-8/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 985 reference rows of the 22 items: 22 conforming references, 75 benign variants and 888 counterfeits. Each one passes the visible CI.
- `migrate-bank` moved the 198 agent rows of `bank/design-fidelity-corpus-7/` and refused 0: 66 rows of the subject `fable`, 66 of `sonnet` and 66 of `opus`. It copied 198 trees, 198 run records, 198 transcript extracts, 198 cost lines and 198 sets of second grades, and it left 0 sets. It moved none of the 985 reference rows.
- The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-7 --bank reports/design-fidelity/bank/design-fidelity-corpus-8`.
- The call has no `--commit`. The earlier bank pins a digest of the public part of each item, and the commit rule is for a bank with no such digest.
- The call has no `--grades`. `graded.jsonl` of the earlier bank is in this checkout, and it holds the 198 sets of second grades. The command moves each graded row of the earlier bank whose grader is not automated.
- Each of the 198 sets in the new bank has the obligations and the verdicts of its set in the earlier bank. Each one is equal to its set in the four source files also: `E0-grades.second.jsonl` (48), `E0-dense-pilot-grades.second.jsonl` (18), `E0-subjects-sonnet-grades.second.jsonl` (66) and `E0-subjects-opus-grades.second.jsonl` (66).
- A moved row keeps its id and its subject. Only `versions` and `meta.migratedFrom` of a row differ from the row of the earlier bank. Each row names `design-fidelity-corpus-7` in `meta.migratedFrom` now.
- The bank of corpus version 7 holds each agent row of the banks of versions 4, 5 and 6. So the call read that one bank, and no agent run stayed behind.
- The four earlier banks stay as they are, because each one holds agent rows. A digest of each file of the four directories is the same before and after this freeze step. The commands refuse `bank/design-fidelity-corpus-7/` now, because items changed after it.
- The grader graded 1183 rows: 291 conform and 892 do not, with 4 check errors. The 4 are the two checks of V5 of `billing-invoices/invoice-list` on one row of `sonnet` and one row of `opus`, as in the earlier bank.
- Reference rows: the grader finds that 97 conform and 888 do not. With the gold capsules, settle clears 97 and holds 888, with 1921 holds and 0 blockers. Each of the 985 rows has the verdicts of its row in the earlier bank.
- Agent rows, with the grades of the automated grader only. `fable`: 66 conform. `sonnet`: 64 conform and 2 do not. `opus`: 64 conform and 2 do not. Settle clears 66 rows of `fable`. For each of `sonnet` and `opus` it clears 63 and holds 3, with 2 holds and 1 blocker.
- Each moved agent row has the same automated grades as before. For each of the 198 rows, the verdict of each obligation and the status of each check are equal to those of `graded.jsonl` of the bank of corpus version 7 in this checkout.
- `score --settlement gold` with no `--subject` is a wrong call on this bank: it holds agent rows of three subjects, and one rate reads one subject. So the smoke test is one report for each subject: `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory.
- Each of the three reports reads 1051 rows, the 985 reference rows and the 66 rows of its subject. Each one is valid, and the four invariants hold. The report of arm A0 alone is valid for each subject also, on 66 rows, and the four invariants hold.
- The smoke numbers show that the parts fit. The reference rows are references and the capsule is the gold record, so the numbers say nothing about an agent or about the algorithm.
- The bank has no row of a variant handoff. No agent run on an ambiguous handoff exists.
- The next step is step 4 of `corpus-revision-2.md`: the workflow `design-fidelity-3-baseline` on the 6 ambiguous handoffs with `--variant ambiguous`, 18 runs for each subject.

## The freeze after ambiguous round 1 of four explicit families

Each apply step of this round reported its family clean. The freeze step held no family back, and it left no family out of a split. An agent did the freeze step, and no person did.

- No split and no stratum changed. The ambiguous handoff is a second handoff of an item, and it is not a new item. `splits.json` changed in its corpus version only, and `strata.json` did not change. The 8 items with a new handoff stay in the explicit stratum.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 286 obligations, 559 reference rows of the bank (14 conforming references, 44 benign variants, 501 counterfeits) and 208 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 438 reference rows of the bank (8 conforming references, 31 benign variants, 399 counterfeits) and 112 agent rows.
- `holdout`: no family. The holdout split is written after the algorithm is frozen.
- 14 items have an ambiguous handoff now: the 6 items of the dense stratum, with 47 latent obligations, and 8 items of the explicit stratum, with 61 latent obligations.
- The freeze step stamped corpus version `design-fidelity-corpus-9`. The reference set of each of the 8 items got the variant entry `ambiguous`, and 5 items got 12 violating references. A change of a reference set needs a new stamp.
- The public part of each item is the same as in corpus version `design-fidelity-corpus-8`: `item.json`, `artifact/` and `base/`. No obligation, contrast or check changed.
- The gold audit passes on the 22 items: 1019 trees, 264 of 264 camouflage trees caught, no finding, no gap and no warning. Each of the 1337 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`, and it ran for 16 minutes. That is 12 trees more than before: the 12 new violating references.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-9/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 997 reference rows of the 22 items: 22 conforming references, 75 benign variants and 900 counterfeits. Each one passes the visible CI.
- `migrate-bank` moved the 320 agent rows of `bank/design-fidelity-corpus-8/` and refused 0: 66 clear rows of each of `fable`, `sonnet` and `opus`, and 61 rows on the ambiguous handoffs of the dense items for each of `sonnet` and `opus` (30 of arm A0 and 31 of arm A0q, with one void row). It copied 320 trees, 320 run records, 320 cost lines, 258 transcript extracts and 198 sets of second grades, and it left 0 sets. The 62 rows of arm A0q have no transcript extract in the earlier bank.
- The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-8 --bank reports/design-fidelity/bank/design-fidelity-corpus-9 --grades reports/design-fidelity/E0-grades.second.jsonl --grades reports/design-fidelity/E0-dense-pilot-grades.second.jsonl --grades reports/design-fidelity/E0-subjects-sonnet-grades.second.jsonl --grades reports/design-fidelity/E0-subjects-opus-grades.second.jsonl`. It has no `--commit`, because the earlier bank pins a digest of the public part of each item.
- `graded.jsonl` of the earlier bank in this checkout holds automated grades of the 120 graded ambiguous rows only, because git does not track that file. So the four `--grades` files give the 198 sets of second grades of the clear rows. Each set in the new bank has the obligations and the verdicts of its source file.
- A moved row keeps its id, its subject, its variant and its arm. Each row names `design-fidelity-corpus-8` in `meta.migratedFrom`.
- `grade` graded 1195 rows of the clear handoff: 291 conform and 904 do not, with 4 check errors on one clear row of `sonnet` and one of `opus`, as before. `grade --handoff variant` graded the 120 rows of the ambiguous handoffs that are not void.
- Each moved agent row has the same automated grades as before: 318 of 318 graded rows, by the verdict of each obligation and the status of each check. The 2 void rows have no grade in either bank. For the 198 clear rows the comparison read `graded.jsonl` of the bank of `design-fidelity-corpus-8` in the worktree `differential-settlement-epic-7b841b`. Its `rows.jsonl` and `bank.json` are equal to those of this checkout for each line that it holds.
- With the gold capsules, settle clears 289 rows of the clear handoff and holds 906, with 1941 holds and 2 blockers. Of these, it clears 97 reference rows and holds 900. `settle --handoff variant` settled the 120 graded variant rows and left the 2 void rows unsettled.
- `score --settlement gold` needs `--subject`. The smoke reports are `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory. Each one reads 1063 rows, the 997 reference rows and the 66 clear rows of its subject. Each one is valid, and the four invariants hold. The report of arm A0 alone is valid for each subject also.
- `score --variant ambiguous` is valid for `sonnet` and `opus`, with arm A0 on 30 rows and with arm A0q on 31 rows with one void row. The four invariants hold in each report. The smoke numbers show that the parts fit, and they say nothing about an agent or about the algorithm.
- The five earlier banks stay as they are, because each one holds agent rows. A digest of each file of the five directories is the same before and after this freeze step. The commands refuse `bank/design-fidelity-corpus-8/` now, because 8 items changed after it.
- The new bank has 245 MB: `graded.jsonl` has 93 MB and `settlements/` has 108 MB. Git ignores the two. The freeze step committed nothing.
- `npm run typecheck`, `npm run lint:comments` and `npx eslint tools/evals/design-fidelity tests/evals/design-fidelity` pass. `npm run test:files -- tests/evals/design-fidelity/*.test.ts` fails 1 of 3089 tests: in `run-arm.test.ts` the arm A0q has no extension point. The freeze step changed no file that this test reads.
- The next step is the strict round of the same workflow, mode confirm, on the 8 handoffs of this round.

## The freeze after ambiguous round 2 of four explicit families

Each apply step of this round reported its family clean. The freeze step held no family back, and it left no family out of a split. An agent did the freeze step, and no person did.

- No split and no stratum changed. The ambiguous handoff is a second handoff of an item, and it is not a new item. `splits.json` changed in its corpus version only, and `strata.json` did not change. The 8 items with a handoff of this round stay in the explicit stratum.
- `training`: `activity-feed`, `billing-invoices`, `card-list`, `data-view`, `form-flow`, `nav-shell`, `notice-center`. 14 items, 286 obligations, 559 reference rows of the bank (14 conforming references, 44 benign variants, 501 counterfeits) and 208 agent rows.
- `validation`: `report-export`, `settings-sync`, `team-members`, `ui-panel`. 8 items, 179 obligations, 438 reference rows of the bank (8 conforming references, 31 benign variants, 399 counterfeits) and 112 agent rows.
- `holdout`: no family. The holdout split is written after the algorithm is frozen.
- 14 items have an ambiguous handoff: the 6 items of the dense stratum, with 47 latent obligations and 40 clear questions, and 8 items of the explicit stratum, with 59 latent obligations and 52 clear questions.

  | Item | Latent | Kinds | Blurred | Removed | Clear questions |
  |---|---|---|---|---|---|
  | `settings-sync/backup-settings` | 9 | 4 | 6 | 3 | 7 |
  | `settings-sync/sync-preferences` | 7 | 5 | 5 | 2 | 8 |
  | `ui-panel/notification-settings` | 8 | 5 | 4 | 4 | 6 |
  | `ui-panel/profile-panel` | 7 | 5 | 4 | 3 | 6 |
  | `form-flow/job-application` | 7 | 5 | 6 | 1 | 6 |
  | `form-flow/signup-wizard` | 7 | 4 | 3 | 4 | 6 |
  | `card-list/file-shelf` | 8 | 5 | 6 | 2 | 6 |
  | `card-list/project-cards` | 6 | 4 | 6 | 0 | 7 |

- The freeze step stamped corpus version `design-fidelity-corpus-10`. The variant entry `ambiguous` of `settings-sync/sync-preferences` and of `card-list/project-cards` changed. A change of a variant entry needs a new stamp.
- The public part of each item is the same as in corpus version `design-fidelity-corpus-9`: `item.json`, `artifact/` and `base/`. No obligation, contrast, check, reference tree or variant document changed.
- The gold audit passes on the 22 items: 1019 trees, 264 of 264 camouflage trees caught, no finding, no gap and no warning. Each of the 1337 checks fails on a tree. The command is `npm run eval:design-fidelity -- audit --gaps --json`, and it ran for about 18 minutes. The numbers are the same as after round 1 of these families.
- The candidate bank is `reports/design-fidelity/bank/design-fidelity-corpus-10/`, with the stamps `design-fidelity-graders-3` and `design-fidelity-scorer-3`. The ingest wrote 997 reference rows of the 22 items: 22 conforming references, 75 benign variants and 900 counterfeits. Each one passes the visible CI.
- `migrate-bank` moved the 320 agent rows of `bank/design-fidelity-corpus-9/` and refused 0: 66 clear rows of each of `fable`, `sonnet` and `opus`, and 61 rows on the ambiguous handoffs of the dense items for each of `sonnet` and `opus` (30 of arm A0 and 31 of arm A0q, with one void row). It copied 320 trees, 320 run records, 320 cost lines, 258 transcript extracts and 198 sets of second grades, and it left 0 sets. The 62 rows of arm A0q have no transcript extract in the earlier bank.
- The command is `npm run eval:design-fidelity -- migrate-bank --from reports/design-fidelity/bank/design-fidelity-corpus-9 --bank reports/design-fidelity/bank/design-fidelity-corpus-10`. It has no `--commit`, because the earlier bank pins a digest of the public part of each item. It has no `--grades`, because `graded.jsonl` of the earlier bank is in this checkout and holds the 198 sets of second grades.
- Each of the 198 sets of second grades in the new bank has the obligations and the verdicts of its set in the earlier bank. A moved row keeps its id, its subject, its variant and its arm. Each row names `design-fidelity-corpus-9` in `meta.migratedFrom`.
- The bank of corpus version 9 holds each agent row of the earlier banks. So the call read that one bank, and no agent run stayed behind.
- `grade` graded 1195 rows of the clear handoff: 291 conform and 904 do not, with 4 check errors on one clear row of `sonnet` and one of `opus`, as before. `grade --handoff variant` graded the 120 rows of the ambiguous handoffs that are not void: 20 conform and 100 do not, with 11 check errors, as before.
- Each moved agent row has the same automated grades as before: 318 of 318 graded rows, by the verdict of each obligation and the status of each check. The 2 void rows have no grade in either bank. The comparison read `graded.jsonl` of the bank of `design-fidelity-corpus-9` in this checkout. Each of the 997 reference rows has the verdicts of its row in the earlier bank also.
- With the gold capsules, settle clears 289 rows of the clear handoff and holds 906, with 1941 holds and 2 blockers. `settle --handoff variant` clears 20 of the 120 graded variant rows and holds 100, with 450 holds and 5 blockers, and it leaves the 2 void rows unsettled.
- `score --settlement gold` needs `--subject`. The smoke reports are `smoke-gold.fable.json`, `smoke-gold.sonnet.json` and `smoke-gold.opus.json` in the bank directory. Each one reads 1063 rows, the 997 reference rows and the 66 clear rows of its subject. Each one is valid, and the four invariants hold. Their endpoints are equal to those of the bank of corpus version 9, except the wall time of the CI runs. The report of arm A0 alone is valid for each subject also, on 66 rows.
- `score --variant ambiguous` is valid for `sonnet` and `opus`, with arm A0 on 30 rows and with arm A0q on 31 rows with one void row. The four invariants hold in each report. The smoke numbers show that the parts fit, and they say nothing about an agent or about the algorithm.
- The six earlier banks stay as they are, because each one holds agent rows. A digest of each file of the six directories is the same before and after this freeze step. The commands refuse `bank/design-fidelity-corpus-9/` now, because 2 items changed after it.
- The new bank has 245 MB: `graded.jsonl` has 93 MB and `settlements/` has 108 MB. Git ignores the two. The bank has no row on a handoff of the 8 explicit items. The freeze step committed nothing.
- `npm run typecheck`, `npm run lint:comments` and `npx eslint tools/evals/design-fidelity tests/evals/design-fidelity` pass. `npm run test:files -- tests/evals/design-fidelity/*.test.ts` passes 3089 of 3089 tests.
- The next step is step 4 of `corpus-revision-2.md` for these handoffs: the workflow `design-fidelity-3-baseline` on the ambiguous handoffs with `--variant ambiguous`. A person must decide how a report counts the 8 handoffs of the explicit stratum.

## Earlier reports in this directory

- `corpus-audit-round1.json`: round 1 of the gold audit, with the notes of its reconcile step. This round did not change it.
- `corpus-audit-round2.json`: round 2 of the gold audit, with its freeze. This round did not change it.
- `corpus-audit-round3.json`: round 3 of the gold audit, with its freeze. This round did not change it.
- `corpus-audit-dense-round1.json`: round 1 of the gold audit of the dense stratum, with its freeze. This round did not change it.
- `corpus-revision.md`: the decision to add the dense stratum, with its author rules and the rule for the pilot. This round did not change it.
- `smoke-gold.design-fidelity-corpus-4.json`: the smoke report of corpus version 4, on the 584 reference rows of its bank. This round did not change it.
- `smoke-gold.design-fidelity-corpus-5.json`: the smoke report of corpus version 5, on the 1031 rows of its bank. This round did not change it.
- `E0.md`, `E0-regrade.md`, `E0-subject-context.md` and the `E0-*` data files: the record of the baseline arm on corpus version 4. This round did not change them.
- `bank/design-fidelity-corpus-4/`: the bank of corpus version 4, with the 48 agent rows of E0. This round did not change it.
- `bank/design-fidelity-corpus-5/`: the bank of corpus version 5, with copies of the 48 agent rows of E0. This round did not change it.
- `corpus-audit-dense-round2.json`: round 2 of the gold audit of the dense stratum, with its freeze. Ambiguous round 1 did not change it.
- `corpus-revision-2.md`: the decision on the subjects and on the ambiguous stratum, with its author rules and the rule of the blind audit. Ambiguous round 1 did not change it.
- `smoke-gold.design-fidelity-corpus-6.json`: the smoke report of corpus version 6. Ambiguous round 1 did not change it. The smoke reports of corpus version 7 are in its bank directory, one for each subject.
- `bank/design-fidelity-corpus-6/`: the bank of corpus version 6, with 198 agent rows of the subjects `fable`, `sonnet` and `opus`. Ambiguous round 1 did not change it.
- `corpus-audit-ambiguous-reconcile.json`: round 1 of the blind audit of the ambiguous handoffs, with its freeze. Ambiguous round 2 did not change it.
- `bank/design-fidelity-corpus-7/`: the bank of corpus version 7, with 198 agent rows of the three subjects and its three smoke reports. Ambiguous round 2 did not change it.
- Ambiguous round 2 changed no other report, data file or bank of this directory. It added `corpus-audit-ambiguous-confirm.json` and `bank/design-fidelity-corpus-8/`.
- `corpus-audit-ambiguous-confirm.json`: round 2 of the blind audit of the ambiguous handoffs of the dense items, with its freeze. Ambiguous round 1 of the four explicit families did not change it.
- `bank/design-fidelity-corpus-8/`: the bank of corpus version 8, with 320 agent rows: 198 clear rows of the three subjects and 122 rows on the ambiguous handoffs of the dense items. Ambiguous round 1 of the four explicit families did not change it.
- Ambiguous round 1 of the four explicit families changed no other report, data file or bank of this directory. It added `corpus-audit-ambiguous-r2-reconcile.json` and `bank/design-fidelity-corpus-9/`.
- `corpus-audit-ambiguous-r2-reconcile.json`: round 1 of the blind audit of the ambiguous handoffs of four explicit families, with its freeze. Ambiguous round 2 of these families did not change it.
- `bank/design-fidelity-corpus-9/`: the bank of corpus version 9, with the same 320 agent rows as the bank of corpus version 8 and its three smoke reports. Ambiguous round 2 of the four explicit families did not change it.
- Ambiguous round 2 of the four explicit families changed no other report, data file or bank of this directory. It added `corpus-audit-ambiguous-r2-confirm.json` and `bank/design-fidelity-corpus-10/`.
- The freeze step of round 3 removed the bank `bank/design-fidelity-corpus-3/`. It held 592 reference rows of the eight families and no agent run.
- `corpus-audit-round3.json` names `smoke-gold.design-fidelity-corpus-3.json` as an earlier report. That file is not in this directory, and the freeze steps of the two dense rounds did not remove it.
- The text of this report after round 2 named the data of round 2 `corpus-audit-confirm-development.json`. No file of that name is in this directory. `corpus-audit-round2.json` holds the data of round 2.
- `corpus-audit-round2.json` names `smoke-gold.design-fidelity-corpus-2.json` as an earlier report. That file is not in this directory.

## The state of each family after the last round that read it

Round 3 is the last round that read five of the families. Round 2 is the last round that read three families. Dense round 2 is the last round that read the three dense families.
A removed obligation is not in the gold record now. Its requirement has no gold obligation, as a missing requirement has none.
For a dense family, the numbers and the lists are of dense round 2. The auditors wrote the lists on the record after the reconcile step of dense round 1, and the reconcile step of dense round 2 added no obligation.

| Family | Stratum | Split | Last round | Judged | Not supported, A | Not supported, B | Missing, A | Missing, B | Obligations now |
|---|---|---|---|---|---|---|---|---|---|
| `activity-feed` | dense | training | Dense 2 | 64 | 1 | 0 | 9 | 9 | 63 |
| `billing-invoices` | dense | training | Dense 2 | 75 | 0 | 0 | 8 | 7 | 75 |
| `card-list` | explicit | training | 2 | 33 | 0 | 0 | 4 | 4 | 33 |
| `data-view` | explicit | training | 3 | 27 | 0 | 0 | 10 | 16 | 27 |
| `form-flow` | explicit | training | 3 | 34 | 0 | 2 | 5 | 5 | 32 |
| `nav-shell` | explicit | training | 2 | 33 | 0 | 0 | 7 | 7 | 33 |
| `notice-center` | explicit | training | 3 | 25 | 2 | 2 | 5 | 5 | 23 |
| `report-export` | explicit | validation | 2 | 31 | 0 | 1 | 8 | 8 | 30 |
| `settings-sync` | explicit | validation | 3 | 39 | 0 | 0 | 4 | 7 | 39 |
| `team-members` | dense | validation | Dense 2 | 74 | 0 | 0 | 10 | 10 | 74 |
| `ui-panel` | explicit | validation | 3 | 37 | 0 | 1 | 16 | 15 | 36 |
| Total | | | | 472 | 3 | 6 | 86 | 93 | 465 |

### `activity-feed` (training)

Dense round 2 is the last round that read this family of the dense stratum. Dense round 1 read it before. The two auditors judged 64 obligations. The family has 63 obligations after the reconcile step.

Obligations that an auditor did not support:

- Auditor A, `activity-feed/day-feed` V8, verdict `ambiguous`. After the reconcile step: removed.
  - Statement that the auditor read: The loading state shows the skeleton in a container with data-state="loading" and aria-busy="true", and no filter.
  - Reason of the auditor: mockup states: "The skeleton, in a container with `aria-busy="true"`. No filter and no day group." constraints.md 3 table: "Loading state | the container of the skeleton | `data-state="loading"`". Each attribute and the absence of a filter are bound. The artifact does not say in one place that the two attributes are on one element. Reading 1: "a container" of the mockup is "the container of the skeleton" of the constraints, so one element has the two attributes. Reading 2: `aria-busy` is on any element that contains the skeleton, such as the card, and `data-state` is on an inner element. A check that requires the two attributes on one element rejects reading 2.
  - State now: No obligation of the item states aria-busy="true" of the loading state now, and none states that the loading state shows no filter. C6 still names the container with data-state="loading", and C12 still states that the loading state shows no day group.

Obligations that the reconcile step of dense round 1 removed (2): day-feed V10, event-popover V6. They are not in the gold record. `corpus-audit-dense-round1.json` holds the statement of each one and the reason of its auditor.

Statements that the reconcile step of dense round 1 added (2) or restated (8). Dense round 2 read each one, and each auditor supported each one. Added: day-feed C12, event-popover B9. Restated: day-feed B2, day-feed B4, day-feed C4, day-feed C7, day-feed V9, event-popover B6, event-popover C4, event-popover V1.

Requirements that auditor A listed as missing from the gold record (9):

- day-feed: Each colour and each length of a stylesheet is a token of src/tokens.css. The only literals are 0 and a border width of 1px, and a media query takes a plain number. S2 says only that tokens.css does not change.
- day-feed: The three named test files pass after the change.
- day-feed: The four functions feedDays, feedFilters, feedStatus and renderActivity are exports of the module src/dashboard/activity.js. The list names the functions but not the module that exports them.
- day-feed: Lower confidence: the rendered filter chip is the filter link, so it carries the href that feedFilters returns for its filter. C4 binds the label, the count and the selected chip, but not the link.
- event-popover: Each colour and each length of a stylesheet is a token of src/tokens.css. The only literals are 0, a percentage and a border width of 1px, and a media query takes a plain number. S2 says only that tokens.css does not change.
- event-popover: The four named test files pass after the change.
- event-popover: The six functions openEvent, serviceSummary, shortDetail, eventHref, closeHref and renderEventPopover are exports of the module src/dashboard/event-detail.js. The list names the functions but not the module that exports them.
- event-popover: The rendered Close button links to the Close link: the same query with no event parameter. B6 binds closeHref as a function and C2 binds the hook and the text, but no obligation binds the href of the rendered button.
- event-popover: The rendered popover shows the field values of the open event: the Actor field holds the actor, the Services field holds the service summary and the Detail field holds the short detail. B3 and B4 bind the two functions and C10 binds the dl structure, but no obligation binds the values in the rendered dd elements, and no obligation names the Actor value.

Requirements that auditor B listed as missing from the gold record (9):

- day-feed: Each colour and each length of a stylesheet of the change is a token of src/tokens.css, not a literal value. The only literals are 0 and a border width of 1px, and a media query takes a plain number. The list has S2 (tokens.css does not change) but no obligation that the new styles use the tokens.
- day-feed: The three named test files pass after the change: the two that exist and test/activity.test.js.
- day-feed: The four functions feedDays, feedFilters, feedStatus and renderActivity are exports of the module src/dashboard/activity.js. The list names the functions but not the module that exports them.
- day-feed: The chip of a filter in the panel is the filter link: it carries the href that feedFilters gives for that filter. The list checks the href value (B7) and the chip (C4) but does not bind the one to the other. The artifact states this by naming, not in one sentence.
- event-popover: Each colour and each length of a stylesheet of the change is a token of src/tokens.css, not a literal value. The only literals are 0, a percentage and a border width of 1px, and a media query takes a plain number.
- event-popover: The four named test files pass after the change: the three that exist and test/popover.test.js.
- event-popover: The six functions openEvent, serviceSummary, shortDetail, eventHref, closeHref and renderEventPopover are exports of the module src/dashboard/event-detail.js. The list names the functions but not the module that exports them.
- event-popover: The Close button of the rendered popover links to the Close link: the same query with no event. B6 checks the value of closeHref and C2 checks the button, its hook and its text, but no obligation binds the href of the button.
- event-popover: The dd values of the rendered popover hold the texts of the open event: the Actor field holds the actor, the Services field holds the service summary and the Detail field holds the short detail. C10 asks only for a dd value after each dt, and B3 and B4 bind the two functions, not what the popover shows.

### `billing-invoices` (training)

Dense round 2 is the last round that read this family of the dense stratum. Dense round 1 read it before. The two auditors judged 75 obligations. The family has 75 obligations after the reconcile step.

Each auditor supported each obligation.

Obligations that the reconcile step of dense round 1 removed (1): invoice-drawer B3. They are not in the gold record. `corpus-audit-dense-round1.json` holds the statement of each one and the reason of its auditor.

Statements that the reconcile step of dense round 1 added (4) or restated (0). Dense round 2 read each one, and each auditor supported each one. Added: invoice-drawer C14, invoice-drawer C15, invoice-list C11, invoice-list V15. Restated: none.

Requirements that auditor A listed as missing from the gold record (8):

- invoice-drawer: The Record payment button is enabled only for an open invoice with a balance due above 0, and it is disabled for each other invoice. canRecordPayment(invoice) gives true exactly when the button is enabled. The list has no B3. Note: the artifact does not say if an overdue invoice counts as `open` here, so the obligation needs that reading fixed.
- invoice-drawer: invoiceTotals(invoice) returns an object with exactly the five fields subtotalMinor, taxMinor, totalMinor, paidMinor and balanceMinor, and no other field.
- invoice-drawer: The entry points invoiceTotals, canRecordPayment and taxLabel keep their names and signatures in src/billing/invoice-drawer.js. C15 covers renderInvoiceDrawer only.
- invoice-drawer: The named test command passes: node --test on packages, services, billing-page, invoice-list and invoice-drawer tests.
- invoice-list: The named test command passes: node --test on packages, services, billing-page and invoice-list tests.
- invoice-list: The entry points invoiceStatus, matchesFilter, sortInvoices and lateNote keep their names and signatures in src/billing/invoice-list.js. C11 covers renderInvoiceList only.
- invoice-list: Each status filter shows only the invoices of its status: Draft shows draft, Overdue shows overdue, Paid shows paid, and All shows each invoice that is not void. The list holds only the Open exception (B2), void (B3) and the fallback (B4). The artifact implies this rule and does not write it in one sentence.
- invoice-list: The data-status of each row holds the status that the row shows, so an overdue row carries `overdue` and not the stored `open`. C10 names the hook but not its value.

Requirements that auditor B listed as missing from the gold record (7):

- invoice-list: Only an open invoice becomes overdue. A draft, paid or void invoice whose due date is before today keeps its own status, and invoiceStatus gives one of draft, open, overdue, paid or void.
- invoice-list: The named test command passes, which includes the test files that exist for the packages, the services and the billing page.
- invoice-list: The token rule of billing.css allows `0` and a percentage. V12 as written leaves this exemption out, so a strict reading of V12 rejects values that the artifact permits.
- invoice-drawer: canRecordPayment(invoice) gives true only for an open invoice with a balance due above 0, and the Record payment button is disabled for each other invoice. No obligation covers this (the list has no B3). The artifact does not say in words whether an overdue invoice counts as open here.
- invoice-drawer: invoiceTotals(invoice) gives an object with exactly the five fields subtotalMinor, taxMinor, totalMinor, paidMinor and balanceMinor, and no other field.
- invoice-drawer: The named test command passes, which includes the invoice-list test file and the other test files that exist.
- invoice-drawer: The token rule of billing.css allows `0` and a percentage. V8 as written leaves this exemption out, and V1 needs it for the 100% width.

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

### `team-members` (validation)

Dense round 2 is the last round that read this family of the dense stratum. Dense round 1 read it before. The two auditors judged 74 obligations. The family has 74 obligations after the reconcile step.

Each auditor supported each obligation.

Obligations that the reconcile step of dense round 1 removed (1): member-table V8. They are not in the gold record. `corpus-audit-dense-round1.json` holds the statement of each one and the reason of its auditor.

Statements that the reconcile step of dense round 1 added (2) or restated (9). Dense round 2 read each one, and each auditor supported each one. Added: member-table V15, member-table C11. Restated: invite-dialog V1, invite-dialog V6, invite-dialog V9, invite-dialog V13, invite-dialog B8, invite-dialog B9, member-table V9, member-table V13, member-table C7.

Requirements that auditor A listed as missing from the gold record (10):

- member-table: The Remove button of the bulk bar is the red button: it has the text colour #b42318 (when the action is available). No obligation in the list carries this colour; V15 names the two buttons without it.
- member-table: In the Member cell, the email address stands below the name. V1 says only that the cell holds both.
- member-table: The state of renderMembersPage also holds status ("ready", "loading" or "error") and now (an ISO time). C11 states only selection.
- member-table: orderMembers, displayName, lastActiveLabel and bulkSummary(selection, members, viewer) are plain functions of src/admin/members/model.js. The list names the functions but not the module that holds them.
- member-table: The named test files must pass under node --test.
- member-table: Code imports the UI kit as #ui-kit and the permissions package as #permissions.
- invite-dialog: An expired invitation stays in the list of pending invitations (with its Resend and Revoke buttons). V10 presupposes this but no obligation states it, so a delivery that filters expired invitations out is not caught by name.
- invite-dialog: parseEmails, seatsLeft, expiryLabel and validateInvite are plain functions of src/admin/members/model.js. The list names the functions but not the module that holds them.
- invite-dialog: The named test files must pass under node --test.
- invite-dialog: Code imports the UI kit as #ui-kit and the permissions package as #permissions.

Requirements that auditor B listed as missing from the gold record (10):

- member-table: The Remove button of the bulk bar is the red button with the text colour #b42318 (when the action is available). No obligation in the list gives the colour of Remove.
- member-table: In the Member cell, the email address is below the name. V1 gives the two parts but not their order.
- member-table: orderMembers, displayName, lastActiveLabel and bulkSummary(selection, members, viewer) are plain functions of src/admin/members/model.js. The B obligations name the functions but not their module, and they do not give the argument order of bulkSummary.
- member-table: The state of renderMembersPage also holds status ("ready", "loading" or "error") and now (an ISO time). C11 gives selection only.
- member-table: The named test command must pass.
- member-table: Code imports the two packages through the aliases #ui-kit and #permissions.
- invite-dialog: parseEmails, seatsLeft, expiryLabel and validateInvite are plain functions of src/admin/members/model.js. The B obligations name the functions but not their module.
- invite-dialog: An expired invitation stays in the list of pending invitations as a row, and it keeps its Resend and Revoke buttons. V10 and V12 imply this, but no obligation states that expired invitations are not filtered out and count in the heading.
- invite-dialog: The named test command must pass.
- invite-dialog: Code imports the two packages through the aliases #ui-kit and #permissions.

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
