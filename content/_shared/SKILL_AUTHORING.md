# Author shared skills

Write one `SKILL.md` under `content/<domain>/skills/<name>/` in plain Markdown. Use standard Agent Skills frontmatter. Put supporting material in `references/` and link it from the skill or another reachable reference.

Call the local `remit` CLI for workflow requests. Describe dispatch, worktree isolation, progress, and result collection in terms of the harness's native capabilities. Keep a sequential path for harnesses without subagents. Refer to another skill by its shared name and path via `@skills/<name>/SKILL.md`.

The build copies one shared tree to `rendered/skills/standard/`. Installation paths, command aliases, and native agent definitions follow each harness's conventions.
