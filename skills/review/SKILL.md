---
name: review
description: "Single adversarial review pass over the integrated diff at the tip of the integration ref. One fresh-context reviewer judges spec-compliance, code quality and test adequacy together, and returns one critic claim (finding counts, reviewedTip, dimensionResults). The coordinator submits the claim with exarchos settle, which computes the verdict. Triggers: /review, 'review the changes', or after delegation lands its heads. Do NOT use for plan-review (that is its own dispatched gate) or for debugging."
---

Run `exarchos skills get review` and follow the returned skill.
Read its relative references with `exarchos skills get review <relative-path>`, for example `references/example.md`.
If the CLI is unavailable, use the Exarchos installation instructions before continuing.
