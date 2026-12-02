# Local request contracts

The verb registry declares the request schema, response envelope, admission
requirements, capabilities, effects and replay policy for each public verb.
The CLI validates requests and calls the dispatch core in the same process.
`remit describe` reads these declarations for callers.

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

Run the release builder from the source checkout whose registry it will stamp.
See [release identity](../install/release/README.md) for the manifest and
installer checks.
