# Refactor Exploration Checklist

## Scope Assessment

### Files Analysis
- [ ] List all files that will be modified
- [ ] Count total files affected
- [ ] Identify file types (source, test, config, docs)

### Module Analysis
- [ ] List modules/packages affected
- [ ] Identify cross-module dependencies
- [ ] Check for circular dependencies that might complicate refactor

### Test Coverage
- [ ] Check test coverage of affected code
- [ ] Identify test gaps
- [ ] Note tests that will need updating

### Documentation Impact
- [ ] List documentation that references affected code
- [ ] Identify architecture docs that may need updates
- [ ] Check for API documentation impacts

## Track Selection

### Polish Track Indicators (all must be true)
- [ ] <=5 files affected
- [ ] Single concern being addressed
- [ ] No cross-module changes
- [ ] Good test coverage exists
- [ ] Documentation changes are minor

### Overhaul Track Indicators (any one triggers)
- [ ] >5 files affected
- [ ] Multiple concerns being addressed
- [ ] Cross-module changes required
- [ ] Test coverage gaps exist
- [ ] Architectural documentation needs updating

## Scope Rule

Select the track from the file list:

- **Polish:** 5 files or fewer, in one top-level module.
- **Overhaul:** more than 5 files, or more than one top-level module.

The top-level module of a file is the first directory of its path. Write the result as one sentence, the scope assessment, and put it in the workflow block of the typed plan:

```json
{ "track": "polish", "scopeAssessment": "Four files in src/auth, no public API change." }
```

Keep the file list, the module list and the test coverage in the brief. No Exarchos call records them.
