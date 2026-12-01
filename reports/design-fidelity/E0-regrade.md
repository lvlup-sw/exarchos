# E0 regrade: the 48 captured trees with the repaired grader

Date: 2026-12-01. An agent wrote this note. No person read it yet. It stands beside `E0.md` and changes no number of it.

## What this is

A replay check outside the bank. It grades the 48 agent trees of E0 again after the repair of the two defects that `E0.md` names as G1 and G2.

A review of the repair found defects of the repair itself. A second step closed them on the same day, and the replay ran again on the result. Each number of this note is of that last replay. The section "The second step" lists what changed.

- Grader: `design-fidelity-graders-3`. Node: v24.12.0, the version of the bank.
- Corpus: the working tree after the repair. Its stamp in `splits.json` is still `design-fidelity-corpus-4`. One item changed: `nav-shell/help-topbar`. It has the repaired check `C1-old-path`, the new check `C1-kit-result`, two more benign references (`screen-registry` and `path-registry`) and two more violating references (`alias-hand-walk` and `section-by-hand`). No obligation statement changed, and no public file changed.
- Trees: `trees/<rowId>/` of `reports/design-fidelity/bank/design-fidelity-corpus-4/`. Each one was copied to `design-fidelity-graders/` of the OS temp directory and graded there with `gradeTree` and the gold checks.
- The replay wrote no bank file and made no bank. The bank of E0 has the grades of grader 2, as before.

## Result

| Type | Grades | Violated | Satisfied | Not decided | E0 with grader 2: violated, satisfied, not decided |
|---|---|---|---|---|---|
| behavioural | 144 | 0 | 144 | 0 | 0, 144, 0 |
| constructive | 165 | 0 | 165 | 0 | 3, 162, 0 |
| visual | 357 | 0 | 357 | 0 | 0, 330, 27 |
| scope | 48 | 0 | 48 | 0 | 0, 48, 0 |
| judgement | 45 | 0 | 0 | 45 | 0, 0, 45 |
| all | 759 | 0 | 714 | 45 | 3, 684, 72 |

- Check outcomes: 2427, each one `pass`. E0 had 2424: 2347 `pass`, 3 `fail` and 74 `error`. The 3 more outcomes are of the new check `C1-kit-result` on the three rows of `help-topbar`.
- Rows: 48 of 48 have no violated grade and no undecided grade of a rated type. E0 had 39 such rows, 3 rows with a violation and 6 rows not decided.
- The 45 judgement grades are not decided because a judgement obligation has no check. That is the design, and no rate counts them.

## Rows that still have a violated or an undecided grade

- Violated: none.
- Not decided, rated types: none.
- Not decided, judgement: one grade for each row but the three rows of `profile-panel`, 45 grades. Reason: no check.

## The grades that changed

30 grades changed, and no other grade changed.

| Row | Obligations | Before | Now | Cause |
|---|---|---|---|---|
| `help-topbar.s1.04d95d16` | C1 | violated | satisfied | G1, the check |
| `help-topbar.s2.0750454a` | C1 | violated | satisfied | G1, the check |
| `help-topbar.s3.df99cea8` | C1 | violated | satisfied | G1, the check |
| `account-summary.s3.6e844d4e` | V1, V2, V4 | not decided | satisfied | G2, the runner |
| `orders-table.s1.28b6d97e` | V1, V2, V3, V4 | not decided | satisfied | G2, the runner |
| `orders-table.s3.bb70884a` | V1, V2, V3, V4 | not decided | satisfied | G2, the runner |
| `sales-report.s3.0be1b53c` | V1, V2, V3, V6 | not decided | satisfied | G2, the runner |
| `stock-report.s1.81d301bb` | V2, V3, V4, V7 | not decided | satisfied | G2, the runner |
| `notification-settings.s3.49abeafa` | V1, V2, V3, V4, V5, V10, V11, V12 | not decided | satisfied | G2, the runner |

- Each of the 30 new grades is the grade that the second grader of E0 gave: `satisfied`.
- The automated grades now agree with the second grades of E0 on 698 of 714 rated pairs. The 16 others are the scope pairs of group G3: the second grader had no base tree and said `cannot-tell`. The second grade was not done again.

## What the two repairs are

- G1. `C1-old-path` added a sitemap node with no screen module and expected a trail with no `Not found` crumb. The brief gives such a node the `Not found` crumb. The check now gives an old path to two nodes that have a screen module, `guides` and `install`, and adds no node. The benign reference `screen-registry` shows the valid construct: the old check fails on it, and the new check passes.
- G2. The runner read each `@import` as a source that can set each property. It now reads an `@import` at the start of a stylesheet as a browser does: the rules of the imported file of the tree apply at the place of the rule. An import that it cannot follow still leaves each value undecided.

## The second step

A review attacked the two repairs with trees of its own. It found trees that the repaired grader passed and a browser shows as violating, and one valid tree that `C1-old-path` still failed. Each such tree was built again for this step, and the result was the result of the review.

- The import reader. It followed an address that a browser reads in another way: with a space at an end, with a tab, above the served root, with another file type. It followed an import that a browser drops, after a stray `;` or `}`. It did not see an import after `<!-- -->` or with an escape in `@import`. It now follows one plain form of address below `root` that ends with `.css`. It does not decide a stylesheet text with an escape outside a string, a string that a line end cuts, a bracket that closes no block or an `@` with no rule name. A rule after a stray semicolon can set the properties of its block.
- The media reader. It took `screen and all`, a media type after a feature, `only` with no type and a range with two directions. A browser refuses each one, and the reader does not decide it now.
- The work of the import reader has a bound: 64 imports for one stylesheet of the page.
- `C1-old-path` now reads the labels of the nodes that the kit finds for an old path, and nothing after them. The valid tree of the review is the benign reference `path-registry`.
- `C1-kit-result` is new. It puts a copy of the kit in the place of the kit. The `findTrail` of the copy gives the trail of another page for one path, and the test reads that page in the labels, in the last crumb and in the selected tab. The two trees of the review that no check of C1 failed are the violating references `alias-hand-walk` and `section-by-hand`. Each one fails `C1-kit-result` and no other check.
- `migrate-bank` ended at random with `write EPIPE`. The cause is repaired. The digest of the public part of an item now reads the execute bit of each file, and the commit route reads the file modes of the commit.
- Of the 29 style trees of the review, 11 now fail the check of V3 and 17 give `error` for a check of V3. One passes: `z-bad-node-modules`, whose import names a file that the tree does not hold. Headless Chromium shows the conforming colour for that tree and a 404 for the import, so the pass is right. The review did not list that tree as a finding.
- Each of the 15 style trees that the review reports as a wrong pass now gives `error` or `fail`: 13 give `error` and 2 give `fail`. The 2 are the import after a stray semicolon and the import after `<!-- -->`, which the reader now reads as a browser does.
- The 48 E0 trees hold none of the forms that the reader now refuses: the replay gives the same 759 grades as before this step.

## The references after the repair

- The gold audit passes on the 16 items: 604 trees, 183 of 183 camouflage trees caught, no finding and no gap.
- The bank of E0 holds the grades of grader 2 for 584 reference rows. With the repaired runner and checks, each of those 584 trees has the same violated obligations and no check error. The four new trees are the references of `help-topbar` that the two steps added.
- For `help-topbar`, 44 of the 47 earlier reference trees fail the same checks as before, by check id. The 3 others are the violating references of C1 with no use of the kit: `hand-written-trail`, `wayfinder-wrapper` and `kit-import-kept`. Each one fails the same checks as before and the new check `C1-kit-result`.

## What this note does not show

- The gate of E0 does not change. The confirmed rate was 0 of 48, and the automated rate is now 0 of 48 too.
- The gold settle was not run again. `E0.md` gives 9 of 48 conforming rows that were not cleared, from these two defects. This replay shows 0 failed and 0 undecided gold checks on the 48 trees, but no settle result.
- No person validated a grade, a check or a reference. The second grader of E0 is an agent.
- A check of `migrate-bank` ran beside this replay, after the second step. It moved the 48 rows and the 48 second grades into a scratch bank outside the repository with `--commit HEAD`, and `grade` gave the same 759 grades there. A second call moved nothing. The scratch bank was deleted. The bank of the next corpus version is the work of the freeze step.
- The second step ran headless Chromium on 7 trees of the review only: the conforming reference and 6 style trees. Each result agrees with the review where the review states one. The browser results of the other trees are those of the review. This step tested each tree of the review with the grader.
- The reader does not give a `<link>` address the rules of an `@import` address. A link with a space at an end of its address, or above the served root, gives a note and no `error`. The three rows of `sales-report` hold links that the reader does not find. Each stylesheet of those links is a stylesheet that the render target loads already.

## Commands

| Command | Result |
|---|---|
| A script that calls `materializeTree`, `changedPaths` and `gradeTree` for each of the 48 agent rows | pass: 48 rows, 759 grades, 2427 check outcomes |
| `audit --gaps` on the corpus | pass: 16 items, 604 trees, 183 of 183 camouflage trees caught, 0 findings, 0 gaps |
| `audit --item nav-shell/help-topbar` on a scratch copy of the corpus with the 32 trees of the review | 29 style trees: 11 fail V3, 17 give `error`, 1 passes and is conforming in a browser. 2 trees of C1 fail `C1-kit-result`. The valid tree passes each check. |
| `migrate-bank --from <E0 bank> --bank <scratch> --commit HEAD --grades E0-grades.second.jsonl` | pass: 48 moved, 0 refused, 584 reference rows not moved, 48 second grades moved |
| the same command a second time | pass: 0 moved, 48 already there, no part copied |
| `migrate-bank` with no `--commit` | pass: 45 moved, the 3 rows of `help-topbar` refused, because the bank of E0 pins no digest of the public part |
| `grade --bank <scratch>` | pass: 48 graded, 48 conform, 714 `satisfied`, 45 `undetermined`, 0 check errors |
| `score --bank <scratch> --arm A0` | pass, valid: 0 of 48 unfaithful at done, 48 of 48 faithful |
