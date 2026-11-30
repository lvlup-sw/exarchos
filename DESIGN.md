# Remit product design

Remit helps people who delegate work to coding agents check whether the implementation delivers the behavior they planned. Use this guide for the website, README, diagrams, plugin artwork and review surfaces.

## Identity

![Remit lockups and icons on their approved backgrounds](docs/public/brand/remit/preview.png)

Use the **Routes symbol with the Wave m wordmark** wherever readers first encounter Remit. Use the standalone Routes symbol for favicons and compact app chrome where the name is already visible. The icon uses the same paths as the symbol in the lockup. Preserve the supplied artwork, proportions and spacing when resizing.

| Surface | Foreground | Background | Artwork |
| --- | --- | --- | --- |
| Light | Oxblood `#752B39` | Apricot `#F7D8AF` | [Lockup](docs/public/brand/remit/light-lockup.svg) · [Icon](docs/public/brand/remit/light-icon.svg) |
| Dark | Ochre `#F3BE65` | Espresso `#342823` | [Lockup](docs/public/brand/remit/dark-lockup.svg) · [Icon](docs/public/brand/remit/dark-icon.svg) |

Match the artwork to its immediate background. For Markdown that follows the reader's theme, use the [README picture element](README.md) as the pattern. Give a standalone lockup the accessible name “Remit”. Use empty alt text when adjacent text already names the product.

## Website and documentation

Use the [Astro homepage](docs/src/pages/index.astro) as the reference for public pages. Its dark canvas is `#251E1C`, primary text is `#FFF1DC`, supporting text is `#DBCDBD`, and links are underlined in `#F6BE65`. Commands sit on a recessed `#362C27` surface. Reserve the brighter accent for links, the mark and details that guide the eye.

Set the public page title in Georgia and body text in the system sans serif at a 1.5 line height. Use monospace for commands, revision IDs and literal output. On the homepage, the title can use the full content width. Set it at 2.6–4.25rem with a 1.17 line height, and allow up to 64ch for the introduction. Keep installation commands selectable and let long commands scroll within their own block.

For a sequence such as Prepare, Execute and Settle, keep the steps in reading order when columns collapse. For a receipt or technical report, align requirements, findings and evidence in rows so readers can compare them directly.

## Product language and diagrams

Name the actor and what they do. **Prepare** freezes the approved plan and checks in a capsule. **Execute** is the agent's work in its own harness. **Settle** checks the claims and evidence at a specific Git revision and records a receipt. Keep command names lowercase and literal, such as `remit prepare`.

Use a diagram when it explains a relationship that prose leaves hard to see. In the [verification handoff](docs/public/brand/remit/verification-handoff.svg), readers can follow the approved checks and the agent's claims into settlement. Label each input and put the outcome at the point where the reader needs it. Motion can trace a handoff once the static diagram is legible. Honor reduced-motion preferences and keep every essential label visible in a still frame.

## Review a change

- Compare the mark with the [brand specimen](docs/public/brand/remit/index.html) on the intended background. Check compact icons at 16, 24 and 32 pixels.
- Read the page at phone width. Check heading order, keyboard focus, link contrast and command overflow.
- Read a finding without its color or animation. Its text should identify the affected requirement, the observed result and the evidence a reviewer can inspect.
