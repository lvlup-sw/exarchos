# fix(gates): count plan revisions from the event log, and cover a DR only through Implements

- **(a reference):** the revisions-exhausted guard read `planReview.revisionCount`, which only a reconcile writes. The guard saw 0, so the `plan-review -> blocked` edge never opened.
- **(a reference):** `check_plan_coverage` covered a DR-N requirement through a keyword match, even when no task implements it.

Refs (a reference), (a reference), (a reference)
