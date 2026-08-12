# Header Status Indicator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify the three console-header health indicators with one reusable component while retaining the coordinated projection mode label.

**Architecture:** A focused presentational component owns indicator markup and status classes. `V5AppShell` keeps every existing runtime state branch and only maps those results into the component API; `App.css` owns the shared visual contract and a header-scoped projection-mode adjustment.

**Tech Stack:** React 19, CSS, Node test runner, Vite, Electron

---

### Task 1: Add the failing header status contract

**Files:**
- Create: `tests/header-status-indicator-source.test.mjs`

- [ ] Write a source contract asserting that `StatusIndicator` exists, is imported by `V5AppShell`, is rendered three times in `.header-status`, preserves `projectionDisplayStatus.projectionConnected`, and removes the legacy header connection element.
- [ ] Run `node --test tests/header-status-indicator-source.test.mjs` and confirm it fails because the component does not exist.

### Task 2: Implement the shared component and status mapping

**Files:**
- Create: `src/v5/ui/components/StatusIndicator.jsx`
- Modify: `src/v5/ui/V5AppShell.jsx`

- [ ] Implement the minimal `StatusIndicator({ label, status, title })` component with a normalized status class and shared dot.
- [ ] Replace the three header status fragments with `StatusIndicator` uses while preserving the existing voice, projection connection, save text, and projection mode logic.
- [ ] Add display-only save status classification for normal, warning, and error.
- [ ] Run the focused test and confirm it passes.

### Task 3: Unify the header visuals

**Files:**
- Modify: `src/App.css`

- [ ] Replace header-only voice/projection connection CSS with the shared indicator rules.
- [ ] Scope the projection mode label adjustment to `.header-status .projection-status` so other layout surfaces do not change.
- [ ] Run the focused test and the complete `npm test` suite.

### Task 4: Verify the desktop application

**Files:**
- No source changes expected.

- [ ] Run `npm run build` and confirm a successful Vite production build.
- [ ] Run `cd "/Users/crystal/Desktop/CodexUse/桌面项目/lyrics-projection" && npm run electron:dev`.
- [ ] Inspect the Electron console header for equal indicator sizing, correct red/yellow/green dots, connected/disconnected projection transitions, retained projection mode, and unchanged surrounding layout.
- [ ] Review the final diff to ensure only the planned files changed and pre-existing user changes remain intact.
