---
name: ux-prototypes-slim
description: Compare UX designs for the editor or public site with mock-ups or working controls. Use only when the slim version is requested.
---

Run on the `Prototype author` lane (`.agents/lanes.md`), using one author and
relaying owner questions.

Help me choose how this should work for staff using the editor or people reading
published roadmaps. Ground designs in audience goals, agreed requirements and
every open story question (including API-visible choices). Inspect live desktop
and phone screens first, and agree with me which questions to explore.

Make one comparison page with genuinely different approaches to each main journey,
usually three, using the same realistic examples throughout. Match the real app's
tokens, shell chrome, layout and component styles. Show desktop and phone views
where layout matters, with working controls where I need to feel the interaction.

Test designs against every agreed scenario, read/write and binding ADR. Compare
trade-offs in `docs/analysis/`, recommend an approach, surface every decision and
missing read or write, link it from supporting epics' _Related_, and deliver the
page and analysis through `implement-story-slim`.
