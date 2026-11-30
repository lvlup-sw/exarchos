# Remit release rehearsal

Run the stages in [workflow.json](workflow.json) against one implementation PR above the planning PR. The [release contract](contract.md) defines the target and the [destination ledger](destinations.md) tracks external dependencies.

For a case-insensitive census of tracked paths and blobs, pass the spelling and revision to the inventory script. An empty result means the revision has zero matches.

```sh
bash tools/migrations/remit/inventory.sh "$previous_name" HEAD
```

Keep the signed previous release, a database with pending WAL data, its evidence directory and a receipt export. Import from a copy and compare the receipt, replay and export against the originals. Verify backup recovery using the original executable.

Run the [live Claude Code qualification](claude-qualification.md) after RC2 publication and activation of the Claude catalog pin.

Release the public site and run both installer commands from a clean profile. Verify host selection, retry and a CLI-only install before switching the default release. Record the first failed check and retain the previous release if a rehearsal fails.
