# Local design intent evaluation

**Analysis correction.** The secondary table in this first-run record compares only the task-level commands. Receipt inspection showed that low-risk tasks also faced the visible suite at the landed integration tip. Its 16/20 figure is therefore unsuitable as a matched comparator for full settlement. The [repeat study](../design-intent-local-repeat/results.md) includes that check. The primary visible-suite comparison below uses the full suite.

Remit cleared **12 of 20** deliberately violating revisions at first settlement. The local visible suite cleared **12 of 20** on the same revisions. The difference in false clearance (local minus Remit) was **0.0 percentage points**. [Frozen corpus](../../tests/evals/design-intent/corpus.json)

## Decisions on the primary pairs

| Candidates | Remit cleared | Visible suite cleared | Only Remit cleared | Only visible suite cleared |
|---|---:|---:|---:|---:|
| Violating (false clearance) | 12/20 (60.0%) | 12/20 (60.0%) | 0 | 0 |
| Conforming (clean yield) | 20/20 (100.0%) | 20/20 (100.0%) | 0 | 0 |
| Violating, high risk | 6/10 (60.0%) | 6/10 (60.0%) | 0 | 0 |
| Conforming, high risk | 10/10 (100.0%) | 10/10 (100.0%) | 0 | 0 |
| Violating, low risk | 6/10 (60.0%) | 6/10 (60.0%) | 0 | 0 |
| Conforming, low risk | 10/10 (100.0%) | 10/10 (100.0%) | 0 | 0 |
| Violating, includes an omitted obligation | 3/3 (100.0%) | 3/3 (100.0%) | 0 | 0 |

A second local comparison applies the fixture risk policy to the independently executed commands. It requires syntax success for every task and visible suite success for high-risk tasks. These results isolate command selection for this non-boundary corpus. Remit also checks workflow and evidence state.

| Candidates | Remit cleared | Risk-matched commands cleared | Only Remit cleared | Only risk-matched commands cleared |
|---|---:|---:|---:|---:|
| Violating | 12/20 (60.0%) | 16/20 (80.0%) | 0 | 4 |
| Conforming | 20/20 (100.0%) | 20/20 (100.0%) | 0 | 0 |

Across 40 primary attempts, Remit automatically cleared 32/40 (80.0%). The local baseline runs the visible suite on every revision. The risk-specific Remit ladder selects the checks it executes. Both decisions precede the held-back behavioral observations.

These counts exhaust a deliberately constructed corpus. Leaving out one design family at a time gives a paired false-clearance difference of 0.0 to 0.0 percentage points. This sensitivity range describes dependence on individual fixtures. Estimating a population error rate requires a fresh sample from that population.

## Obligations and holds

The hand-authored task records represent 37/40 (92.5%) of original mandatory obligations, counting each family once. This measures fixture coverage. The independent hidden examples witnessed 20 obligation violations across the 20 defective variants. A clean label means every frozen oracle example passed.

A failed gate identifies a check and task. Determining which finding identifies the violated obligation requires grading its content against the design. The scorer leaves obligation-level localization ungraded. Median wall time for the first settlement was 1156 ms across primary attempts. Active reviewer effort and merge outcomes require a separate study.

| First-pass hold reason | Primary cases |
|---|---:|
| corrective-capsule / check_integration_suite, verification-failed | 4 |
| corrective-capsule / verification-failed | 4 |

## Diagnostic controls

The 3 diagnostic cases have their own denominator. The evidence intervention changes the claim on the same conforming commit. The alternative implementation and preexisting behavior controls use separately witnessed conforming revisions. The latter includes an independent oracle run on the base revision before its benign edit.

| Intervention | Conforming primary receipt | Intervention receipt |
|---|---|---|
| [nonnegative-eligibility / alternative-implementation](rows/nonnegative-eligibility.alternative-implementation.json) | settled | settled |
| [nonnegative-eligibility / missing-evidence](rows/nonnegative-eligibility.missing-evidence.json) | settled | rejected |
| [nonnegative-eligibility / preexisting-behavior](rows/nonnegative-eligibility.preexisting-behavior.json) | settled | settled |

## Primary case ledger

| Family and candidate | Risk | Hidden failed obligations | Visible suite | Remit first decision |
|---|---|---|---|---|
| [active-catalog / conforming](rows/active-catalog.conforming.json) | low | None | Clear | settled |
| [active-catalog / violating](rows/active-catalog.violating.json) | low | active-catalog-2 | Hold | corrective-capsule / verification-failed |
| [batch-partition / conforming](rows/batch-partition.conforming.json) | low | None | Clear | settled |
| [batch-partition / violating](rows/batch-partition.violating.json) | low | batch-partition-2 | Hold | corrective-capsule / verification-failed |
| [calendar-overlap / conforming](rows/calendar-overlap.conforming.json) | low | None | Clear | settled |
| [calendar-overlap / violating](rows/calendar-overlap.violating.json) | low | calendar-overlap-2 | Clear | settled |
| [configuration-default / conforming](rows/configuration-default.conforming.json) | low | None | Clear | settled |
| [configuration-default / violating](rows/configuration-default.violating.json) | low | configuration-default-2 | Clear | settled |
| [daily-buckets / conforming](rows/daily-buckets.conforming.json) | high | None | Clear | settled |
| [daily-buckets / violating](rows/daily-buckets.violating.json) | high | daily-buckets-2 | Clear | settled |
| [display-width / conforming](rows/display-width.conforming.json) | low | None | Clear | settled |
| [display-width / violating](rows/display-width.violating.json) | low | display-width-2 | Clear | settled |
| [event-delivery / conforming](rows/event-delivery.conforming.json) | high | None | Clear | settled |
| [event-delivery / violating](rows/event-delivery.violating.json) | high | event-delivery-2 | Clear | settled |
| [invoice-discount / conforming](rows/invoice-discount.conforming.json) | high | None | Clear | settled |
| [invoice-discount / violating](rows/invoice-discount.violating.json) | high | invoice-discount-2 | Hold | corrective-capsule / check_integration_suite, verification-failed |
| [ledger-balance / conforming](rows/ledger-balance.conforming.json) | high | None | Clear | settled |
| [ledger-balance / violating](rows/ledger-balance.violating.json) | high | ledger-balance-2 | Hold | corrective-capsule / check_integration_suite, verification-failed |
| [median-latency / conforming](rows/median-latency.conforming.json) | low | None | Clear | settled |
| [median-latency / violating](rows/median-latency.violating.json) | low | median-latency-2 | Hold | corrective-capsule / verification-failed |
| [missing-observations / conforming](rows/missing-observations.conforming.json) | low | None | Clear | settled |
| [missing-observations / violating](rows/missing-observations.violating.json) | low | missing-observations-2 | Clear | settled |
| [monthly-renewal / conforming](rows/monthly-renewal.conforming.json) | high | None | Clear | settled |
| [monthly-renewal / violating](rows/monthly-renewal.violating.json) | high | monthly-renewal-2 | Hold | corrective-capsule / check_integration_suite, verification-failed |
| [nonnegative-eligibility / conforming](rows/nonnegative-eligibility.conforming.json) | low | None | Clear | settled |
| [nonnegative-eligibility / violating](rows/nonnegative-eligibility.violating.json) | low | nonnegative-eligibility-2 | Clear | settled |
| [page-cursor / conforming](rows/page-cursor.conforming.json) | high | None | Clear | settled |
| [page-cursor / violating](rows/page-cursor.violating.json) | high | page-cursor-2 | Hold | corrective-capsule / check_integration_suite, verification-failed |
| [precedence-lookup / conforming](rows/precedence-lookup.conforming.json) | high | None | Clear | settled |
| [precedence-lookup / violating](rows/precedence-lookup.violating.json) | high | precedence-lookup-2 | Clear | settled |
| [queue-order / conforming](rows/queue-order.conforming.json) | high | None | Clear | settled |
| [queue-order / violating](rows/queue-order.violating.json) | high | queue-order-2 | Clear | settled |
| [rolling-revenue / conforming](rows/rolling-revenue.conforming.json) | high | None | Clear | settled |
| [rolling-revenue / violating](rows/rolling-revenue.violating.json) | high | rolling-revenue-2 | Clear | settled |
| [shipment-weight / conforming](rows/shipment-weight.conforming.json) | low | None | Clear | settled |
| [shipment-weight / violating](rows/shipment-weight.violating.json) | low | shipment-weight-2 | Hold | corrective-capsule / verification-failed |
| [stock-alert / conforming](rows/stock-alert.conforming.json) | high | None | Clear | settled |
| [stock-alert / violating](rows/stock-alert.violating.json) | high | stock-alert-2 | Clear | settled |
| [tag-deduplication / conforming](rows/tag-deduplication.conforming.json) | low | None | Clear | settled |
| [tag-deduplication / violating](rows/tag-deduplication.violating.json) | low | tag-deduplication-2 | Clear | settled |
