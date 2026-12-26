# Shared music composer implementation plan

**Goal:** Render the music prompt with the existing ChatComposer so shared input styling, focus, sizing, scrolling and send controls have one owner.

**Approved scope:** The owner accepted migrating music to ChatComposer. Keep genres, music-only model selection, draft/mode state, estimate and explicit server price confirmation. Keep Enter as a newline in music. Other composers retain their current Enter behavior.

**Architecture:** MusicWorkspace supplies leadingControls (genres), additionalControls (MusicModelSelector), note (MusicOperationPrice), controlled draft and the existing preparation callback. ChatComposer owns InputSurface, ChatTextInput, ChatSubmitButton and control layout. Its optional submitOnEnter defaults to true and disables Enter submission for music. Attachments remain unavailable without an admitted attachment model.

**Constraints:** One active checkout and localhost:7159. No new dependencies, backend or pricing changes, paid jobs, computer control, commit, push or release. Preserve current dirty work and Russian-only publication policy.

## Implementation and verification

- [x] Inspect shared composer, music gates, existing unit tests and responsive evidence.
- [x] Demonstrate failing regressions for newline behavior and use of the common control slots.
- [x] Add the optional newline mode to ChatComposer; migrate music through existing slots.
- [x] Remove the duplicated music prompt shell/control/price layout rules.
- [x] Verify enabled/disabled send, preserved drafts and settings, genre/model selection, full-text growth, scrolling, expand/collapse, focus and server preparation boundaries.
- [x] Run affected music/shared/workspace/conversation/image tests, lint, typecheck and copy policy checks.
- [x] Browser check affected consumers at 360, 390, 768, 1024, 1440, 1920, 2560x1440 and 3840x2160 CSS pixels. Save no-write screenshots and metrics under .cache/responsive-qa/2026-11-17-music-shared-composer/.
- [x] Update the UI index/catalog to route future music input changes through ChatComposer.

## Files

- web/platform/src/components/chat/ChatComposer/ChatComposer.tsx: optional Enter behavior, shared control ownership.
- web/platform/src/components/chat/ChatComposer/ChatComposer.module.css: shared wrapping/right alignment.
- web/platform/src/features/music/MusicWorkspace/MusicWorkspace.tsx: use the common composer with existing domain controls and gates.
- web/platform/src/features/music/MusicWorkspace/MusicWorkspace.module.css: retain domain genre/tool layout; remove the obsolete prompt assembly.
- Corresponding tests and web/platform/docs/ui-index.md / ui-catalog.md: behavioral checks and durable reuse contract.

## Completion evidence

Completed locally. 185 tests in 25 files passed; focused ESLint, TypeScript and Russian/public-copy checks passed. Browser evidence: eight music cases plus 32 shared-consumer cases across the full width matrix; no API mutations. Music checks include common control slots, empty send disabling, native Enter, nine-row growth/scroll, expand/collapse with caret, genre persistence, settings, musical model search and preserved draft. The real browser exposed a multiline accessible-name change; ChatComposer now passes its stable label directly to ChatTextInput. Ordinary search focus remains unchanged. Evidence is in .cache/responsive-qa/2026-11-17-music-shared-composer/{music-summary.json,shared-consumers-summary.json,review-composer.png,review-long.png}. No commit, push or deployment.
