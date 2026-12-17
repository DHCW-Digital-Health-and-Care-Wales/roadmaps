# EPC-031 delivery notes

- **Public-site changes readers can see need owner approval.** Put before/after
  screenshots in the PR for changes to text, marks, fonts, icons or styling.
  Wait for the owner to see and approve them before merging, even in a run
  authorised to merge (owner, 2026-11-23, STY-095 grilling).
- **The public script has about 2 KB to spare.** Lighthouse measured 98,043
  of the 100,000 bytes allowed by `apps/public-site/lighthouserc.json`,
  including Simple Analytics' 6 KB. Its `latest.js` can grow independently.
  Run `pnpm site:lighthouse` before choosing a version when adding or updating
  a package in the site's script, including React, React DOM or Lucide React.
- **Public modules:** follow the [site styling rules](../../../apps/public-site/README.md#styling).
