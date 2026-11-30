# Remit release destinations

The release owner publishes the candidate after a fresh install and an upgrade both pass. Record the tested commit, version, package digest, catalog commit, Worker version and anonymous URL checks in issue #2316.

| Destination | Check before publishing |
| --- | --- |
| Repository | Confirm `lvlup-sw/remit` identifies the intended repository and that release assets, git clones and required checks resolve there. |
| npm | Install the candidate package from the public registry in a clean home. Run `remit doctor`. |
| Plugin catalogs | Verify that both entries in `lvlup-sw/.github` pin the accepted release. Install from each catalog in a clean host profile. |
| CI | Confirm the repository ID, queues, image, webhook and release environment still match the enrolled repository. |
| Downstream projects | Exercise config discovery, imported stores and active runbooks using their actual consumers. Review open issues and project filters before closing the rollout. |
| Public website | Check the home page, both installers and a missing path using anonymous HTTPS. |

## Publish the public website

The Astro build serves two bootstrap scripts at the root of `remit.lvlup.software`. Cloudflare Workers Static Assets serves the generated files. Use the organization account that owns the `lvlup.software` zone. The host must allow anonymous requests.

1. Check out the tested release revision and install its dependencies with `npm ci`.
2. Run `npm run docs:build`. Compare each generated installer with its release source.
3. From `docs/`, run `npm exec --yes --package=cf@1.0.0-rc.2 -- cf deploy ./dist --mode production --dry-run` using Node.js 24.22.
4. Check the target Worker, domain and existing deployment in the organization account. Record the previous Worker version.
5. Dispatch **Publish Remit website** at the verified release tag. The workflow checks the public signed CLI installation before enabling the copyable commands. The production environment supplies `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Use a deployment token scoped to the Worker and custom domain.
6. Fetch both installer URLs without credentials. Compare response bytes to the exact release sources. Run each installer in a clean home. Fetch an unknown path and confirm HTTP 404.

For a public preview, use the same build and deploy command with `--mode preview`. This targets a separate Worker on the account’s public Workers development subdomain. Roll back the production Worker to the recorded version if a public probe fails.
