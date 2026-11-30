# Remit documentation

The static Astro site at [remit.lvlup.software](https://remit.lvlup.software) serves the product overview and the shell and PowerShell installers. Astro reads the installer sources in `tools/release/` at build time. The site publishes only its routes and the contents of `public/`.

Run `npm run docs:dev` for local development or `npm run docs:build` to write `docs/dist/`. The release owner publishes the tested build using the [deployment procedure](../tools/migrations/remit/destinations.md).

[System design](system-design.html) describes the architecture. [Phase gates](phase-gate-taxonomy.html) describes the workflow checks. Planning documents live in `lvlup-sw/docs`. With that repository checked out alongside Remit, run `npm run docs:mount` to read them at paths such as `docs/designs/`, and `npm run docs:unmount` to remove the links. The public site never includes these mounted archives.
