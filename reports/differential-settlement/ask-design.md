# The ask step in Remit: design draft

Date: 2026-12-03. Status: a draft for the maintainer. Nothing under `src/`, `content/` or `tests/` changed.
An agent on `claude-fable-5-2` wrote it. The facts about the product are from `origin/main` at `45bf39630`,
read by an agent on Opus. When the maintainer adopts a part, the spec of record goes to `docs/specs/` through
the plan skill.

## The proposal in one paragraph

Before the person approves a design, the agent lists the points that the design does not decide, with a
default for each. The person approves the default, writes an answer, or leaves the point to the agent. The
answers go into the design record as a typed `decisions` block. The approval digest that prepare already
checks then covers them. Prepare binds each decision to the tasks that it governs. **No verb is added, the
capsule format does not change, and a normal run still has two Remit calls.**

## Why this part and no other

| Part of the protocol | Evidence | In this design |
|---|---|---|
| Ask before the build | Held-out benchmark: 25.4% of latent points wrong with no ask, 2.8% with a plain ask. On 10 real changes of this repository the ask reaches 27 of 33 recorded decisions | The core |
| A default in each question | The agent's default differs from the recorded decision for 14 of 30 reached decisions and equals it for 11 | Required form of a question |
| The question kept beside the answer | 17.4% wrong with the answer alone, 9.6% with the question | The record holds the two |
| Decisions as text for the builder | A plain builder that gets them: 1.7% wrong | Bound into each task |
| At most 12 questions | An earlier form with 48 questions for each handoff was refuted | A limit in the skill |
| A test for each answer | No gain in X1, X6, X9. As a detector: 3 of 3 losses, 0 false alarms in 50 | Left out of the first version |
| Decisions merged into the design prose | The gate of Y1 failed: 1 loss in 13 | Left out. The typed block is in the design file |
| A guide for the questions | A gain on the benchmark of interfaces. No gain on real code changes | A plain text first |

## How it fits the product today

```mermaid
flowchart LR
  P[Person] -- answers --> A
  A[Agent in the harness<br/>plan skill: draft, ask, record] -- design record<br/>with decisions block --> D[(docs/specs file)]
  P -- approves the digest --> D
  D -- prepare, call 1 --> R[Remit<br/>no model]
  R -- capsule: each task holds<br/>its decisions --> W[Workers build]
  W -- claims with rationale<br/>settle, call 2 --> R
```

- **The ask is authoring, so it runs with no Remit call.** The plan skill already ends with the person's
  approval of the SHA-256 of the design file (`content/design/skills/plan/SKILL.md:28`). Design and plan
  authoring sit outside the plane by the decision of 2026-11-05.
- **The approval is the custody.** The person approves the bytes that hold the answers. Remit needs no new
  proof of who answered.
- **The capsule already has the field.** Each task context holds `boundKnowledge.decisions` with a reference,
  a digest and a text (`src/contract/capsule/remit-capsule.ts:129-138`). Today only knowledge files fill it.
- **Settle already takes the choices of the agent.** A claim carries `rationale` entries, and each one names
  a delegated decision of the capsule (`src/registry/actions/orchestrate/settle.ts:131-144`).

## The parts

### 1. The ask, in the plan skill

- **When:** after the draft of the design and its critique, before the approval digest. The oneshot skill
  gets the same step after "write plan".
- **What the agent does:** it reads the design and the code that the change touches. It lists up to 12
  points that the design does not decide and that change what it builds. The most important point is first.
- **The form of a question:** it stands alone, it names the part of the product, it states the options, and
  it states the default that the agent builds with no answer.
- **What the person does:** one of three things for each point.

| Status | Meaning | Cost for the person |
|---|---|---|
| `approved` | The default is the decision | One word |
| `answered` | The person wrote another decision | One or two sentences |
| `delegated` | The agent decides, and says what it chose at settle | Nothing |

- **The text of the step is the plain ask of Y2.** It has no guide. A guide for one domain can come later as a
  reference file, with an eval that shows its gain.
- **Ideate stays as it is.** Ideate asks about the goal before a design exists. This step asks about the gaps
  of a written design.

### 2. The decisions block, in the design record

The plan schema gets one optional list (`src/workflow/design-record/schema.ts:65-73`).

```yaml
decisions:
  - id: Q-3
    question: "MCP session with no flag: which actions can it call? Default: the read-only set."
    default: "The read-only set, and no event append."
    status: answered            # approved | answered | delegated
    answer: "Read-only. The flag is the only way to widen it. No environment variable."
    appliesTo: [DR-2, T-04]     # requirements or tasks
    round: 1                    # 1 before the build, 2 after it
```

Prepare refuses the plan as `PLAN_UNSOUND` when one of these holds:

- A decision has no status, or it is `answered` with no answer.
- `appliesTo` names a requirement or a task that the plan does not hold.
- A decision is longer than 4096 bytes, the limit that a bound decision has today.

The plan schema is strict. A Remit that does not know the block refuses a plan that holds it, so the block
needs the binary of slice S2 or later. A plan with no block stays valid.

The file digest covers the block, so `DESIGN_APPROVAL_MISMATCH` already refuses an edit after the approval.

### 3. The binding, in prepare

- `bindTaskKnowledge` (`src/verbs/prepare/bind-knowledge.ts:48-110`) adds each `approved` and `answered`
  decision to `boundKnowledge.decisions` of each task in `appliesTo`. The text is the question and the answer.
- A `delegated` point goes to `delegatedChoices` of the same tasks.
- A task holds at most 16 bound decisions today, and knowledge files use the same list. A plan that binds
  more to one task is refused.
- The `reference` of a bound decision is a path. It is the path of the design record, and the text starts
  with the id of the decision.
- The receipt of prepare reports three counts: approved, answered and delegated. A plan with no block
  reports zero.
- **No capsule field is new.** `CAPSULE_FORMAT_VERSION` stays `1`, and no authority category is added.

### 4. Settle, with no change in the first version

- The worker states each delegated point that it chose as a `rationale` entry of its claim. That is the
  second ask of the protocol, in the form that the product has.
- The signed receipt already holds the design digest, so it covers the decisions.

### 5. A correction after the build, in a later version

- Before settle, the agent shows the person the points that it chose. The person approves or corrects.
- An approved point stays a `rationale` entry. No call is added.
- A corrected point becomes a decision of round 2 in the design record. The digest changes, so the path is
  the one that exists: a compile-mode prepare with the new approval, a new capsule version, the repair, and
  settle. That is the third call that the plane permits for a required decision.

## What is left out, and why

| Left out | Reason | When to look again |
|---|---|---|
| A new verb or a new event | The two verbs and the approval digest carry the record | If a decision must be recorded with no design change |
| A test for each answer, admitted when it fails first | No measured gain in three stages. It needs prepare to run tests | When a project wants a detector for a rule of behaviour |
| Decisions merged into the prose of the design | No measured need for the builder | For the human reader, as a step of the skill |
| A model in Remit that judges a question or an answer | Remit makes no model call | Never |
| Decisions that reach a later workflow by a new channel | A later builder kept 30 of 33 decisions with no record | A decision that is a rule of the product can become a knowledge file by hand |

## Slices

| Slice | Change | Files | Proof |
|---|---|---|---|
| S1 | The ask step and the form of a question | `content/design/skills/plan/SKILL.md`, the spec template, `content/delivery/skills/oneshot/SKILL.md`, then `npm run build:skills` | The arm with the plain ask on the held-out benchmark stays at its rate |
| S2 | The `decisions` list and its checks | `src/workflow/design-record/schema.ts`, `validate.ts`, `plan-checks.ts` | Unit tests for each refusal. An old plan with no block still passes |
| S3 | The binding and the counts in the receipt | `src/verbs/prepare/bind-knowledge.ts`, `src/verbs/prepare/schemas.ts` | A prepared capsule holds each decision in the right task. The response budget of prepare holds |
| S4 | The delegate skill carries decisions into worker packets and asks for `rationale` on delegated points | `content/delivery/skills/delegate/SKILL.md` | One dogfood workflow from ask to settle |
| S5 | The correction after the build | The delegate skill only | After S1 to S4 have real use |

S1 has value alone: the answers are in the design file that the builder reads. S2 and S3 make the record
typed and bound.

## The design against the invariants and the plane

| Rule | How the design meets it |
|---|---|
| Two public workflow verbs (INV-5d), bounded calls to one CLI (INV-3) | No verb. Zero calls in the ask. Two calls in a normal run |
| Authoring holds no Remit call (decision of 2026-11-05) | The ask is a step of the plan skill |
| The capsule pins authority and scope (INV-11) | Decisions narrow what a task can choose. No new category |
| Schemas constrain arguments and are published (INV-2, INV-5a) | No action schema changes. The block is part of `DesignPlanSchema`, which prepare applies to the design record |
| The runtime assumes no workload (INV-6), content is authored once (INV-4) | The ask text is skill content under `content/`, rendered by the build |
| Each action has a response budget (INV-17) | At most 12 decisions of 4096 bytes. S3 checks the budget of prepare |
| The event log is the source of truth (INV-1) | `workflow.prepared` pins the plan digest and the capsule digest. No new row |
| A human approves a material change | A correction after the build is a design revision with a new approval |

## What the maintainer must decide

1. **Where the record lives.** This draft puts it in the design record as a typed block. The other way is a
   file beside the design, bound like a knowledge file. The block needs no second approval.
2. **Refuse or report.** This draft reports the counts and does not refuse a plan with no block. The stricter
   way is to require the block, which can be empty, at the depths `standard` and `deep`.
3. **Approval of a default.** It halves the written answers in X2. X2 does not show that the fault rate
   stays. This draft keeps it, because 11 of 30 real decisions equal the default.
4. **The limit of 12.** It comes from the benchmark. No stage tests another limit.
5. **The correction after the build.** This draft puts it after the first four slices.

## What the evidence does not cover

- **No person answered a question in a stage.** The load of 10 to 12 questions for each change is not
  measured. `Y2/sheet.md` holds 94 questions that match no recorded decision, for the maintainer to mark.
- **No real change was built with answers.** The benchmark shows the gain for small projects. Y2 shows that
  the questions reach the decisions of real changes.
- **An answer can state one case of a rule.** X10 found that with a scripted author. The form of a question
  with a default is the one guard here, and it is not tested against that fault.
- **The correction after the build is not measured alone.** The full protocol has it, with tests, and gives
  0.6% against 2.8% for the plain ask. Those two rates are not separate (p = 0.21).

## Sources

- Results: `W4.md`, `X1.md`, `X2.md`, `X9.md`, `Y1.md`, `Y2.md`, and `reports/design-fidelity/STATE.md`.
- Product facts on `origin/main`: `src/registry/tools.ts`, `src/verbs/prepare/intent.ts`,
  `src/workflow/design-record/schema.ts`, `src/verbs/prepare/bind-knowledge.ts`,
  `src/contract/capsule/remit-capsule.ts`, `src/registry/actions/orchestrate/settle.ts`,
  `content/design/skills/plan/SKILL.md`, `.remit/invariants.md`, `.remit/knowledge/semantic-plane.context.yaml`.
