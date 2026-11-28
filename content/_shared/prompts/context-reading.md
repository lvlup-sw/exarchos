# Context Reading Instructions

## For Subagents

You are a subagent with isolated context. Your dispatch prompt holds your full task context: the task description, the acceptance criteria, the file and test paths, and the capsule terms. A subagent makes no Exarchos call.

## Reading Task Details

Read the task context from your dispatch prompt. If the prompt names the design record, read the section of your task from that file:

```bash
Read({ file_path: "<design-record-path>" })
```

Your task is the entry of the `exarchos-plan-v1` block whose `id` is `<task-id>`. The capsule terms in your prompt win over the current plan text.

## Reading for Review

If you review, read the diff instead of full files:

```bash
git -C <worktree-path> diff <base-commit>...HEAD
```

## Reading Design Context

If you need design context, read the design record that the prompt names. Read only the sections that you need.

## Best Practices

1. **Read on demand** - Only read files when you need the information
2. **Use diffs** - Prefer diffs over full file contents for reviews
3. **Read your section** - Read the section of your task, not the whole plan
4. **Trust the prompt** - The capsule terms in your dispatch prompt are the terms that settlement judges
