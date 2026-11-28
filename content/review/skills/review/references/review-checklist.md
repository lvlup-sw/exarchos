# Review Checklist

The reviewer runs these checks by reading the integrated diff. They replace the review gates that the coordinator ran as separate calls. Record one `dimensionResults` entry for each dimension. A failed item is a finding with the severity that the item names. Set `passed` to `false` only when the dimension has a HIGH finding, because settlement gives `NEEDS_FIXES` for any entry with `passed: false`. A dimension with only MEDIUM or LOW findings gets `passed: true` and its `findingCount`.

Settlement runs the static analysis of each task, the integration suite at the tip, a security pattern scan and the check-mode invariants. Do not run them again as gates. Read their effect in the diff.

## D1: Security

- No secret, key or token in the diff, including test fixtures that look real (HIGH).
- No string-built SQL, shell or path from input that a caller controls (HIGH).
- No `eval`, `new Function` or dynamic `require` of input (HIGH).
- No disabled TLS check, no weak hash for a password, no permissive CORS added (HIGH).
- See `security-checklist.md` for the full list.

## D2: Static analysis

- Run the lint and the typecheck of the project at the tip with the project tools. A new error is a finding (HIGH).
- A suppression comment (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `# type: ignore`) added with no reason is a finding (MEDIUM).
- A new `any` or an unchecked cast in strict TypeScript is a finding (MEDIUM).

## D3: Context economy

- A new file over the size norm of the project, or a function that holds several responsibilities, is a finding (LOW, or MEDIUM when it blocks a reader).
- Duplicated blocks across tasks that one helper can serve are a finding (MEDIUM).

## D4: Operational resilience

- An empty `catch`, or a `catch` that swallows the error with no log and no rethrow, is a finding (HIGH). An intentional fire-and-forget telemetry call with a comment is not a finding.
- A `console.log` or debug print left in production code is a finding (MEDIUM).
- A network or file call with no timeout or no error path is a finding (MEDIUM).

## D5: Workflow determinism

- A `.only` or `.skip` left in a test is a finding (HIGH).
- A test that reads the clock, a random source or the network without a seam is a finding (MEDIUM).
- A debug artifact (a temporary file, a commented-out block, a `TODO` with no owner) is a finding (LOW).
