---
description: Prepare and publish a Remit release and update both plugin catalogs
---

# Release Remit

The release owner selects the version and owns cutover and rollback. Follow the [cutover ledger](../../tools/migrations/remit/destinations.md) for the v3 rename.

## Prepare the candidate

Start from a clean checkout of the release branch. If the candidate already has the requested version, keep it. Otherwise run `npm version <version> --no-git-tag-version` and update `PREVIEW_VERSION` in `tests/unit/install/packaging-consistency.test.ts` to match.

```bash
npm run version:sync
npm run version:check
npm ci
npm run typecheck
npm run test:run
npm run build
bash tests/scripts/sync-versions.test.sh
```

Review the version changes in both host manifests, the root manifests and the lockfile. Merge the tested candidate through the normal review process. Record its commit and the signed fresh-install and upgrade results before cutover.

## Publish the tested commit

The release owner tags the verified revision. Run these commands from that checkout when the candidate is cleared for publication.

```bash
VERSION=$(jq -r .version package.json)
git tag -a "v${VERSION}" -m "v${VERSION}"
git push origin "v${VERSION}"
```

Follow the tag's [Release workflow](../../.github/workflows/release.yml). It signs the native assets, runs the native proof, publishes both CLI packages and attaches the assets to the GitHub release. For a prerelease, check the `rc` dist-tag for both packages on the public npm registry.

## Update the plugin catalogs

Codex and Claude install `remit@lvlup-sw` from the release Git tag. Verify that the published tag resolves to the tested commit. Preserve the existing `exarchos@lvlup-sw` catalog entry through v3.x.

Use an up-to-date clone of `lvlup-sw/.github` at `~/.claude/plugins/marketplaces/lvlup-sw`. Run the sync from the release checkout. The first command commits both catalog changes locally for review.

```bash
bash tools/release/sync-marketplace.sh --no-push
bash tools/release/sync-marketplace.sh --check
```

Publish that catalog commit through the organization's normal review process. Verify the release ref in both published descriptors.

```bash
for catalog in .claude-plugin/marketplace.json .agents/plugins/marketplace.json; do
  gh api "repos/lvlup-sw/.github/contents/$catalog" --jq .content |
    base64 -d | jq -e --arg ref "v${VERSION}" '.plugins[] | select(.name == "remit") | .source.ref == $ref' || exit 1
done
```

Install from the published catalog in clean Codex and Claude Code homes, then verify the local Code registration in Claude Desktop. Record the package versions, tag, release URL, catalog commit and upgrade results in the cutover ledger.
