# Documentation Update Checklist

## Purpose

Every refactor MUST update affected documentation. This is not optional. Code without accurate documentation creates technical debt.

## Before Starting

1. Review `docsToUpdate` list from brief
2. Read each document to understand current state
3. Note specific sections that need changes

## Documentation Types

### Architecture Documentation

**When to update:** Structure, module organization, or dependencies changed

**What to check:**
- [ ] Component diagrams accurate
- [ ] Module descriptions current
- [ ] Dependency arrows correct
- [ ] Technology choices documented

### API Documentation

**When to update:** Public interfaces, method signatures, or behavior changed

**What to check:**
- [ ] Function/method signatures match code
- [ ] Parameter descriptions accurate
- [ ] Return value documentation correct
- [ ] Examples still work
- [ ] Error cases documented

### README Files

**When to update:** Setup, usage, or configuration changed

**What to check:**
- [ ] Installation steps current
- [ ] Configuration examples valid
- [ ] Usage examples work
- [ ] Prerequisites listed

### Inline Comments

**When to update:** Complex logic moved or rewritten

**What to check:**
- [ ] Comments explain "why" not "what"
- [ ] No stale comments referring to old code
- [ ] Complex algorithms documented
- [ ] TODO items addressed or updated

## Verification

After you update the documentation, check the links with the project link checker, or read each link target. Then:

1. [ ] Read each updated document fresh
2. [ ] Verify that the code references are accurate
3. [ ] Test any code examples

## The documentation claim

Commit the updated documents on the integration branch. The settle batch carries one documentation claim with the stage id, the paths and the commit:

```json
"documents": [ { "stageId": "polish-update-docs", "paths": ["docs/architecture/auth.md", "README.md"], "head": "<commit sha>" } ]
```

Use `overhaul-update-docs` as the stage id on the overhaul track. Settlement checks that each path is in the tree of that commit.

## If No Documents Need Updating

If the brief lists no documents to update, check that this is correct:

1. Review the affected areas.
2. Confirm that no public interface changed.
3. Confirm that no architectural change was made.
4. Write a documentation review record that lists the documents checked and why each can stay as it is. Commit the new record on the integration branch before critic review. Put its path in the documentation claim and use the commit that added it as the claim head.

## Common Mistakes

| Mistake | Correction |
|---------|------------|
| "Docs don't need updating" | Always verify; code changes usually need doc updates |
| Update code examples only | Also update prose descriptions |
| Skip architecture docs | These are often most important |
| Leave TODO comments | Address or remove them |
| Assume readers know context | Document the "why" |
