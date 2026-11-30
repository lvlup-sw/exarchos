# Remit release destinations

The release owner publishes the candidate after a fresh install and an upgrade both pass. Record the tested commit, version, package digest, catalog commit, Worker version and anonymous URL checks in issue #2316.

| Destination | Verified before publication | Check at cutover |
| --- | --- | --- |
| Repository | GitHub repository ID `1128070111`, default branch `main`. | After the rename, resolve `lvlup-sw/remit` to that same ID and download the historical v2.15 and RC1 assets. |
| Packages | Remit targets `@lvlup-sw/remit@3.0.0-rc.2` on the `rc` tag. The reviewed `@lvlup-sw/strategos-contracts@0.18.0` tarball matches the package lock. | Compare the public contract package with the lock and run a clean `npm ci`. After publication, install the public Remit package and run `remit doctor`. |
| Signing | Both installers pin the same Ed25519 public key. Its SPKI SHA-256 is `d2fca66dacff71fc1d05b7d39c08ce1d6f64f07da3bc6fcadb8e26ad7883f460`. | Supply the matching publisher key through the Actions secret `REMIT_RELEASE_SIGNING_KEY`. Verify the signed candidate on every native target. |
| Plugin catalogs | Both host entries are staged in [organization PR #265](https://github.com/lvlup-sw/.github/pull/265) for tag `v3.0.0-rc.2`. | Activate the catalog pins once the tag resolves. Install in clean Codex and Claude profiles. |
| Buildkite | The staged enrollment retains cluster `2412dcd1-70f8-4c7f-a221-9c3461118cca`, admission pipeline `01a218c4-173a-4e1e-a941-53f75ec1ee5c` and run pipeline `01a218c4-1a06-4c6d-9997-8d67d0f15aa4`. | Switch pipeline routing and the GitHub ruleset together. Verify the new required check reports on a PR. |
| Website | The [public preview](https://lvlup-remit-preview.lvlup-dev.workers.dev/) runs on worker `lvlup-remit-preview` in `lvlup-dev`. The production zone belongs to `lvlup-prod`. GitHub's `CLOUDFLARE_ACCOUNT_ID` points to that account. | Deploy worker `lvlup-remit` to `remit.lvlup.software` and run the anonymous checks below. |
| Rollback | The published RC1 tag, source SHA and release owner are in the [release contract](contract.md). The prior binary replayed a separately restored store backup. | Record the actual installed version, catalog pins and Worker state immediately before switching traffic. |

The cutover checklist in issue #2316 tracks live credentials, downstream updates, approval and production evidence.

## Publish the public website

The Astro build serves two bootstrap scripts at the root of `remit.lvlup.software`. Cloudflare Workers Static Assets serves the generated files. Use the organization account that owns the `lvlup.software` zone. The host must allow anonymous requests.

1. Check out the tested release revision and install its dependencies with `npm ci`.
2. Run `npm run docs:build`. Compare each generated installer with its release source.
3. From `docs/`, run `npm exec --yes --package=cf@1.0.0-rc.2 -- cf deploy ./dist --mode production --dry-run` using Node.js 24.22.
4. Check the target Worker, domain and existing deployment in the organization account. Record the previous Worker version.
5. Dispatch **Publish Remit website** at the verified release tag. The workflow checks the public signed CLI installation before enabling the copyable commands. The production environment supplies `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Use a deployment token scoped to the Worker and custom domain.
6. Fetch both installer URLs without credentials. Compare response bytes to the exact release sources. Run each installer in a clean home. Fetch an unknown path and confirm HTTP 404.

For a public preview, use the same build and deploy command with `--mode preview`. This targets a separate Worker on the account’s public Workers development subdomain. Roll back the production Worker to the recorded version if a public probe fails.
