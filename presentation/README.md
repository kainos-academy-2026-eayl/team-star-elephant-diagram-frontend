# Team Star Elephant Diagram presentation

An independent Astro slide deck. The existing Express app, dependencies and Azure
deployment are unchanged. Requires Node >=22.23.4; Pages CI uses Node 24.
TypeScript 6 is used here because `@astrojs/check` does not yet support
TypeScript 7. The root Biome configuration disables unused-symbol analysis and
import organisation only for Astro files: Astro's own checker understands
template references that Biome's partial Astro support does not.

## Preview and check

From this directory:

```sh
npm ci
npm run dev
```

Open the URL printed by Astro, including `/team-star-elephant-diagram-frontend/`.
For a production check, run `npm run build`, then `npm run preview`.
Build output is in `dist/`; do not commit generated output or `node_modules/`.

## Edit the deck

- Edit one file per slide in [src/slides](src/slides).
- The opening [checkpoint cover](src/slides/00-cover.astro) contains the team
  names, presentation date, blue-to-green gradient and original SVG line artwork.
- Change the order in [src/deck.ts](src/deck.ts). Each entry's `presenter`
  sets the "Presented by" label shown in the bottom-right of that slide.
- The Azure Resource Structure slide contains its title and the supplied
  [Mermaid diagram](src/assets/architecture.mmd). Edit that source to change it.
  Mermaid renders locally in the browser; no external rendering service is used.
  An invisible layout link keeps Dev and Prod side by side without adding a
  visible connection between environments.
  On small screens the diagram can be scrolled horizontally to retain readable
  labels.
- The
  [landscape site-to-cloud diagram](src/assets/site-to-cloud.svg) shows the supplied
  GitHub, CI/CD and Azure flow in a fixed 16:9 layout. Edit this SVG to change the
  displayed diagram; the [original Mermaid](src/assets/site-to-cloud.mmd) is kept
  as a reference. All fifteen components and fourteen connections are preserved.
  Small screens scroll horizontally rather than shrinking the labels.
  The Azure Resource Structure diagram still uses
  [MermaidSlide.astro](src/components/MermaidSlide.astro).
- Put private rehearsal guidance in each slide's `slot="notes"`.
  Notes are hidden from the normal view, **not confidential**: they are included
  in the published HTML.
- Use `data-fragment="1"`, then `"2"`, etc. for sequential reveals. Use one
  element per number with consecutive numbers.
- Shared layout: [Slide.astro](src/components/Slide.astro).
- Shared styling: [deck.css](src/styles/deck.css).

The visual theme takes its navy/lime palette, warm paper background, editorial
headings and pill-shaped controls from the academy course site. DM Sans and
Cormorant Garamond are self-hosted through Fontsource packages; builds and
presentations do not fetch fonts from Google. Slide content and notes are
independent of these visual styles.

Project visuals live in [src/assets](src/assets). The pipeline, identity and
logging SVGs are original explanatory diagrams based on the configured system, not
screenshots of successful runs, live metrics or delivered alerts. Keep their
labels and alt text in sync with future infrastructure changes.

This is a small standalone implementation, not a copy of the course's internal
`@academy/ui` package. It follows the same one-file-per-slide, config and notes
approach without depending on the course monorepo.

## Present

- Arrow keys, Space and Page Down: next reveal or slide.
- Left/up arrows, Shift+Space and Page Up: previous step.
- Home / End: first / last slide.
- F or the Fullscreen button: enter or leave fullscreen. Escape also exits.
- The slide picker jumps directly to a slide.
- Slide URLs preserve the position, for example `#slide-6.1`.
- Open **Presenter view** on your own screen for notes, next-slide title and
  an elapsed timer. The audience and presenter windows synchronise in either
  direction using BroadcastChannel. Both must use the same origin and browser
  profile. Put the **audience** window, not the notes window, on the projector.
- Printing includes all sixteen slides and revealed content, but not notes.
- On small screens the layout stacks for readable content.

## Complete before presenting

Preparation guidance remains in the speaker notes rather than visible reminder
boxes. Complete the following with verified team details:

1. Confirm the cover's team names and date; assign speakers in every notes block.
2. Replace `[Placeholder]` content on the goal, workbooks, email alerts,
   reflections, AI and key takeaways slides (3, 11, 12, 14, 15, 16).
3. Rehearse the recorded demos: the production site (slide 2) and
   the pipeline video (slide 9). The pipeline recording is stored at
   [pipeline-demo.mp4](public/pipeline-demo.mp4); replace that file to update it.
   It has playback controls, does not autoplay, and pauses when leaving the slide.
   Check recordings for secrets before publishing.
4. The WAF review (slide 13) shows
   [sed-waf-performance.png](public/sed-waf-performance.png); replace the
   file to update it.

The technical slides were based on the sibling backend's
`my-infrastructure/main.tf`, `providers.tf`, `variables.tf`, dev/prod tfvars and
`backend.yml`, plus this repository's CI and image workflows. They describe
configuration, not proof that resources are deployed or GitHub approvals are
enabled. In particular:

- PostgreSQL is an ephemeral sidecar; no persistent volume is configured.
- Dev deploys the just-built backend image and the newest frontend image in ACR
  (or the `FRONTEND_IMAGE_TAG` override); frontend pushes do not deploy by themselves.
- Frontend image publication does not wait for the separate CI workflow.
- Production apply is manual and references the `prod` environment; verify
  required reviewers separately.
- Alert rules, the action group and the workbook are defined in Terraform;
  verify they are applied in each environment before presenting.

Rehearse for 10-15 minutes plus five minutes of questions. Check text size,
keyboard navigation, handovers, sanitised backup screenshots and the demo.
Never publish tokens, credentials, subscription IDs or complete Terraform state.

## Publish on GitHub Pages

Expected URL after deployment:

https://kainos-academy-2026-eayl.github.io/team-star-elephant-diagram-frontend/

1. A repository admin must open **Settings > Pages**, choose **GitHub Actions**
   under **Build and deployment**, and save if prompted. This repository did not
   have Pages enabled when the deck was created.
2. Commit the presentation and
   [presentation workflow](../.github/workflows/presentation.yml) on a feature
   branch and open a PR. The workflow checks and builds PRs without deploying.
3. Merge the reviewed PR into `main`. The **Presentation Pages** workflow builds
   only `presentation/` and deploys only its `dist/` output. It does not need
   Azure credentials or upload application source/environment files.
4. Wait for the deploy job and open its environment URL. If needed, rerun using
   **Actions > Presentation Pages > Run workflow** on `main`.

The local deck can be used before Pages is enabled. Merely adding files locally
does not publish the site. Existing application workflows still run according
to their existing triggers when changes are pushed.

The owner URL and repository base path are set in
[astro.config.mjs](astro.config.mjs). Update both if the repository is renamed
or moved. Keep assets base-path-aware; avoid root-relative `/asset` links.

References: [Astro deployment guide](https://docs.astro.build/en/guides/deploy/github/)
and [course slide guidance](https://github.com/KainosSoftwareLtd/technologist-academy-content/blob/main/modules/platforms/README.md#slides).
