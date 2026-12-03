# fix(invariants): Bound check-pattern matching in the conformance gate

`check_invariant_conformance` compiled each catalog pattern with the backtracking JavaScript engine. It matched that pattern against the diff with no limit. A nested quantifier such as `(a+)+$` against a long run in the diff kept the gate busy, and it returned no verdict. Catalog `fileGlob` and `applies-to` globs had the same problem against long paths.

The tests in (a link) prove the fix.
