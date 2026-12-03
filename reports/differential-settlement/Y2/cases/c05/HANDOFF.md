# ci: Remove the private org actions from ci.yml

`lvlup-sw/.github` is private, and a public repository cannot resolve its actions. Since 2026-11-14, the `plan`, CI Lanes Check, Grep Gates and CI Gate jobs of `ci.yml` failed at "Set up job" with `Unable to resolve action lvlup-sw/.github`. Every push to `main` was red. Pull request validation moved to Buildkite, so `ci.yml` now runs only on a push to `main` and on dispatch.
