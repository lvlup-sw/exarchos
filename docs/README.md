# Remit documentation

The static Astro site at [remit.lvlup.software](https://remit.lvlup.software) serves the product overview and the shell and PowerShell installers. Astro reads the installer sources in `tools/release/` at build time. The site publishes only its routes and the contents of `public/`.

Run `npm run docs:dev` for local development or `npm run docs:build` to write `docs/dist/`. The release owner publishes the tested build using the [deployment procedure](../tools/migrations/remit/destinations.md).

[System design](system-design.html) describes the architecture. [Phase gates](phase-gate-taxonomy.html) describes the workflow checks. Planning documents live in `lvlup-sw/docs`. With that repository checked out alongside Remit, run `npm run docs:mount` to read them at paths such as `docs/designs/`, and `npm run docs:unmount` to remove the links. The public site never includes these mounted archives.

## Site measurements

The site follows [company-site’s PostHog decision](https://github.com/lvlup-sw/company-site/pull/33). Use a Remit project in the company-owned organization. Keep its key separate from personal product projects. Set `PUBLIC_POSTHOG_PROJECT_TOKEN` and `PUBLIC_POSTHOG_HOST` as variables in GitHub's `production` environment. A verified build with both values empty leaves measurement disabled. Preview builds leave it disabled.

The site extends company-site’s `cta_repo` event with `intent: star`. Each eligible homepage or docs page view sends `cta_repo_view`. The first Star on GitHub click on that page sends `cta_repo`. Both events carry `product: remit`, `site: remit`, the source path, and the placement. In PostHog, divide page views with a click by eligible views. Group the result by placement and source path. The in-memory ID joins the two events for one page load.

Run `npm run docs:stars` to read current stars and recent weekly additions from GitHub. The production deployment records the same report in the job summary. GitHub counts include stars from every source. Keep that report separate from the PostHog click-through funnel.

Verify the production funnel with the browser network panel and the company project’s event feed. Confirm one `cta_repo_view` and one `cta_repo` for a single test visit and click. Verify that the click opens the GitHub repository and that Do Not Track suppresses measurement.
