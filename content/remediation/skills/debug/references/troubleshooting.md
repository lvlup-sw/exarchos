# Troubleshooting

## A refusal from prepare

The refusal names its code and its recovery in `error.message`.
1. `BOOTSTRAP_UNSUPPORTED` that names a `workflow.` field: the workflow block lacks a fact of the track. A thorough plan needs `symptom`, `rcaPath` and `fixDesignPath`. A hotfix plan needs `symptom`. Correct the plan, get approval for the new bytes, and prepare again.
2. `BOOTSTRAP_UNSUPPORTED` that names `on-request`: use `never` or `always`.
3. `DESIGN_APPROVAL_MISMATCH`: the file changed after approval. Show the current file, get approval for its bytes, and prepare again.
4. The other codes are in the refusal table of the delegate skill.

## A settle that does not reach completed

1. Read `outcome` and `phaseMove` of the receipt.
2. `corrective-capsule`: read `unresolved[].cause`. Fix the cause in the worktree of the task, land the new head, and settle a new `batchId` on the same capsule.
3. `phaseMove.kind: "stayed"`: `phaseMove.edges` names each false fact. Correct it, then settle a new `batchId`.
4. Never edit workflow state by hand. Only prepare and settle write it.

## State does not match git

1. Read the workflow with `exarchos describe -f <featureId>`.
2. Compare its tasks and artifacts with `git log` and `git worktree list`.
3. Correct the work with git, then settle again. A difference that settle cannot correct goes to a person.

## The investigation time box ends

1. Stop at 15 minutes and answer the checkpoint questions.
2. Tell the user and switch to the thorough track.
3. Keep every finding for the RCA.
