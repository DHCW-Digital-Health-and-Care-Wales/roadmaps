---
name: ux-prototypes-slim
description: Compare UX designs for the editor or public site with mock-ups or working controls. Use only when the slim version is requested.
---

Run on the `Prototype author` lane in `.agents/lanes.md` (delegate to one author
when on another model, relaying questions).

Help me choose how this should work for staff using the editor or people reading
published roadmaps. Ground designs in the audience's goals, agreed requirements
and every open question on the relevant stories (including API-visible choices).
Inspect the app's live desktop and phone screens first, and agree with me which
open questions to explore.

Make one comparison page with genuinely different approaches to each main journey,
usually three, using the same realistic examples throughout. Match the real app's
tokens, shell chrome, layout and component styles so prototypes look like the
product. Show desktop and phone views where layout matters, with working controls
where I need to feel the interaction.

Try designs against every agreed scenario, read, write and binding ADR. Compare
trade-offs in an analysis under `docs/analysis/`, recommend an approach, surface
every decision and missing read or write, link it from supporting epics, and
deliver both through `implement-story-slim`.
