# Workspace logout Implementation Plan

> Execute this focused local repair with failing regressions before implementation. No commit, push or deployment is authorized by this task.

**Goal:** Confirmed logout opens `/ru`; guest workspace readers never request the authenticated model catalogue.

**Architecture:** Keep the existing logout confirmation, private-state cleanup and cross-tab protocol. Reuse `GenerationCatalogProvider` with `enabled={false}` in `GuestWorkspaceFrame`; suppress reads, cache restoration and retries while preserving authenticated readers. Hide catalogue-only UI for guests.

**Tech Stack:** Existing React/TypeScript components, localized router, Vitest, Playwright and installed Chrome.

## Constraints

- Preserve backend authentication, session revocation, CSRF, pricing and provider admission.
- Use the one active checkout and existing localhost:7159 server; no computer control.
- Retain the explicit `/login` intent during pending logout and the failed-request retry.

## Checks and implementation

- [x] Change the existing confirmation/retry/cross-tab expectations to `/ru`; verify they fail against `/app`.
- [x] Add disabled-provider and real guest-frame regressions covering initial load, cached seed, manual retry, focus/online/timer refresh and resuming authenticated loading.
- [x] Use `router.replace(loginRequestedRef.current ? "/login" : "/")` after confirmation only.
- [x] Add the optional `enabled` provider contract; disable it around the complete guest frame and hide catalogue controls/sections when disabled.
- [x] Run the focused logout, catalogue/cache/sharing, account and workspace suites; lint, types, documentation and applicable existing guards.
- [x] Verify affected guest/authenticated workspace and the logout transition at 360, 390, 768, 1024, 1440, 1920, 2560x1440 and 3840x2160 CSS pixels using headless Chrome. Save actual states and screenshots in ignored `.cache/responsive-qa/2026-11-16-workspace-logout/`.
- [x] Correct the observed 768px heading clipping within the existing 48rem-to-82rem breakpoint; keep the wide desktop single-line rule. Verify real text bounds in the browser before and after the fix.
- [x] Update existing routing/UI contracts and report local-only results with a final clean-scope diff check.
