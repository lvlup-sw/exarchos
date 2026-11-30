# Compatibility contract for the next release candidate

The release owner selected the next release candidate and owns publication and rollback. Keep both command names and supported public aliases through all v3.x releases. Removing them requires a later announced breaking release. The implementation base is PR #2321 at `cad957980dd2118ff6968f5d2070ab666f72f148`.

| Surface | Contract |
| --- | --- |
| Command and plugin | Use `remit` and `remit@lvlup-sw` for new installs. Both binary names must enter the same parser and dispatch code. Preserve arguments, machine output and exit status. Handle existing app registrations and user edits. |
| User environment | Accept `REMIT_` and legacy `EXARCHOS_` spellings for runtime settings. An explicitly set new spelling takes precedence. Preserve each setting’s value semantics and the independent `WORKFLOW_STATE_DIR` and host overrides. Fence both generations of storage and plugin variables when launching checks. |
| Build and template names | Build version/tag, embedded binding and runtime generator placeholders are build inputs. Keep existing build callers working. Classify the `MCP_EXARCHOS_FAMILY` symbol as source code. |
| Store and project | Resolve old and new names to one store. Use an existing legacy root until explicit migration. Reject divergent roots before writing. Preserve explicit overrides, project/worktree priority, pending WAL data, evidence directories, install identity, permissions and user-authored files. Support preview, interruption, retry and recovery with the old binary. |
| Evidence | Keep action IDs, event rows, stored envelopes, schema identifiers, pinned knowledge paths, definition keys, capsule hashes and receipt bytes stable. A prepared RC1 workflow must settle on the candidate. |
| Distribution | Preserve signed legacy manifests, assets, public key pins and download endpoints. Publish both package and CLI entry points for the supported window. Qualify the same candidate bytes on every supported target before switching defaults. |
| Ownership | Runtime owns CLI/config/state and protocol readers. Plugin owns authoring, manifests and generated projections. Native distribution owns package/build/release files and both bootstraps. The coordinator integrates registration, documentation, external destinations and verification. |

The remote RC1 tag peels to `ca58f320611d6e7396796248638685e8f3bf34ba`. Its release notes name an earlier commit. Use the tag and verified asset digests to identify the upgrade input.

The execution-base census has 1,354 matching tracked paths. The three additional matches are the planning files in #2321. Public npm lookup for `@lvlup-sw/remit` and authenticated lookup for the target GitHub repository returned 404. The current Claude marketplace has no Remit entry. No local `remit` executable was on PATH. Verify availability again at publication.

The signed Linux x64 v2.15.0 upgrade fixture has SHA-256 `f148b48cbcc836be95aaf49ad7ffb203a05802da4789998096cddb43815fc598`. Its signed manifest has SHA-256 `0dde96881298877d7257070c58113470c04c47bd52216a42d4be406efd9401f4`. The original bootstrap verified the release signature, source, contract, asset digest and release binding.

The Linux RC1 control binary from the tag job has SHA-256 `811d1730b527ef54eaed557d700d85ed1ab3cf77a8674274e5f77026d31c5e8e`. It prepared two workflows under an approved project catalog and ADR. It settled one, replayed it and exported its evidence. The second remains prepared at capsule version 1. The closed store snapshot contains 1,128,912 bytes of pending WAL and has SHA-256 `7e780caa6b607d4cab28d0f135129dba01a92c34f56e1ad179e79f034aa1c6ad`. The settled adjudication bundle has SHA-256 `12ecb9923aeb20d07b09236ced221d35d45136480e357b904ac97b0655a46b41`.

Preview an existing installation with `remit doctor --migrate-name --dry-run --json`. Close writers, then run it without `--dry-run`. It takes a SQLite backup, copies colocated evidence and settings, and links the new directory name to the original. Both names then use the same WAL and evidence. The result identifies the backup directory. Keep project configuration and knowledge under their original names for active workflows. New projects can use `.remit.yml` and `.remit/`.

If an override points outside the installation, the command lists the paths to back up separately. A conflicting root requires the operator to choose a store. For rollback, the old binary can open the original root. To recover an earlier snapshot, restore the backup to an empty directory and point `WORKFLOW_STATE_DIR` at its `state` subdirectory.
