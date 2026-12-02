# Local request contracts

The verb registry declares the request schema, response envelope, admission
requirements, capabilities, effects and replay policy for each public verb.
An action id is the verb name. The CLI validates a request and calls
`handleActionRequest` in `action-request.ts`, which runs the dispatch core in
the same process and checks the result against the output schema of the verb.
There is no MCP server, client or wire format. `remit describe` reads these
declarations for callers.

`request-context.ts` derives authorization from the authenticated context.
It removes protected keys from caller-supplied hints. Replay claims bind the
request digest and subject to an idempotency key.

`error-families.ts` defines the stable error codes, retry policy and CLI exit
codes. The registry and these shared rules feed the release contract digest.

## Release identity

The release builder derives a canonical digest from live verb declarations,
registered error and exit codes, and protected context keys. It records the
digest in the binary banner and the signed release manifest. The manifest also
records the source tree and raw asset digests.

The capsule schema and its digests live in `capsule/`. A capsule is the frozen
contract that settle judges, so its schema version and digest rules change only
with a recorded decision in `.remit/knowledge/semantic-plane.context.yaml`.

Run the release builder from the source checkout whose registry it will stamp.
See [release identity](../install/release/README.md) for the manifest and
installer checks.
