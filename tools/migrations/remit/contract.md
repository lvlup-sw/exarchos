# Remit release contract

The target is v3.0.0-rc.2. Reed Salus (@rsalus) owns publication and rollback. The signed RC1 tag points to `ca58f320611d6e7396796248638685e8f3bf34ba`.

- Ship one CLI, one package, one plugin identity and one set of release assets under the Remit name.
- Prepare and settle run against the same versioned capsule. Import from an explicit database path and keep the original store available for rollback.
- Publish both bootstrap scripts at the root of the public Remit site. Each verifies the native release and supports CLI-only installation or plugin setup for the selected hosts.
- Qualify a fresh install and an upgrade on the combined implementation before cutover. Record the revision, package digests, host and result.
