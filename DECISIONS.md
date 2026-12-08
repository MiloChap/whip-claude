# Decisions

Decisions made while building the mod (state layout, hover, button colour…) are recorded in the code comments, next to the code they explain.

## 2026-12-07 — English, plugin named `whip`
Decision: the whole repo (code, quips, README) is in English; the plugin is named `whip`.
Reason: to be filled in.

## 2026-12-08 — MIT license
Decision: MIT.
Reason: the plugin validator requires a license; MIT is the usual one for this kind of project.

## 2026-12-08 — README pictures drawn from the code
Decision: the GIF of the hit and the four rage stills are rendered from `hooks/scene.ts` by `scripts/render-media.mjs`, on VS Code's dark background. No screen capture.
Reason: crisp, and regenerated whenever the drawing changes.
