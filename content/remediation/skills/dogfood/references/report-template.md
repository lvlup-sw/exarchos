# Dogfood Report Template

```markdown
## Dogfood Report

**Session:** [workflow name or description]
**Date:** [ISO 8601]
**Workflow type:** [feature | debug | refactor | oneshot | discovery | ad-hoc]

### Summary

| Metric | Value |
|--------|-------|
| Total Exarchos calls | X |
| Failed Exarchos calls | Y |
| Failure rate | Z% |
| Code bugs found | A |
| Documentation issues found | B |
| User errors found | C |

### Trace Summary

| Metric | Value |
|--------|-------|
| Workflows inspected | X |
| Events reviewed | Y |
| Capsules read | Z |
| Feedback reports reviewed | V |
| Trace-only findings | W |

### Code Bugs

#### [CB-1] [Title]
- **Command:** `exarchos settle`
- **Error:** `INVALID_INPUT: ...`
- **Root cause:** [diagnosis]
- **Trace evidence:** [what describe, capsule or export showed]
- **Authoritative ref:** [the help text or the capsule term]
- **Impact:** [blocked workflow / degraded experience / minor friction]
- **Suggested fix:** [specific code change]
- **Files:** [file:line references]

### Documentation Issues

#### [DOC-1] [Title]
- **Command:** `exarchos prepare`
- **Error:** [error code and message]
- **Root cause:** [what the skill says and what the help text or the receipt shows]
- **Skill/Reference:** [content/<domain>/skills/X/SKILL.md:line]
- **Suggested fix:** [the corrected text]

### User Errors

#### [UE-1] [Title]
- **Command:** `exarchos settle`
- **Error:** [error message]
- **What happened:** [agent did X]
- **What should have happened:** [the skill and the help text agree on Y]
- **Skill improvement:** [if the error is common, make the skill clearer]

### Trace-Only Findings

Issues that only the stored record shows:

#### [T-1] [Title]
- **Discovery method:** [describe / capsule / export]
- **Evidence:** [what the record showed]
- **Bucket:** [code_bug / documentation_issue]
- **Suggested fix:** [specific change]

### Issue Drafts

Issue drafts for the Code Bugs and Documentation Issues. After the user confirms a draft, the coordinator files it through its harness, outside governance.

#### Issue: [CB-1 title]
- **Title:** bug: [summary]
- **Labels:** bug
- **Body:** ...

#### Issue: [DOC-1 title]
- **Title:** docs: [summary]
- **Labels:** documentation
- **Body:** ...

### Patterns & Trends

[Recurring failure modes, systemic issues, or improvements to the dogfood process]
```
