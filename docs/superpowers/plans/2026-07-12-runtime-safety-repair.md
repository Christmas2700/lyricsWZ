# Runtime Safety Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development for every behavioral repair. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make preload loading, process ownership, project persistence, CSP, and the current V5 test suite safe and verifiable.

**Architecture:** Keep current V5 UI ownership intact. Add focused CommonJS helpers for atomic persistence and main-process policy, update stale utilities and tests to current module boundaries, and use Electron-only runtime verification.

**Tech Stack:** Electron 42, React 19, Vite 8, Node test runner, ESLint 10, electron-builder.

---

### Task 1: Preload and packaged resources

- [ ] Add a failing source-contract test for sandbox configuration, explicit helper errors, and packaged helper inclusion.
- [ ] Configure the preload to load its adjacent CommonJS helper in development and ASAR builds while preserving a minimal bridge fallback.
- [ ] Build and package, then inspect the produced application resources.

### Task 2: Main-process security and lifecycle

- [ ] Add failing tests for the single-instance lock, second-instance focus behavior, strict production CSP, and development-only Vite origins.
- [ ] Integrate the lock before `whenReady`, add focus/restore behavior, install CSP headers, and preserve projector fallback/recreation.

### Task 3: Atomic project persistence

- [ ] Add failing tests for temp-file write, fsync, `.bak`, atomic rename, recovery, and cleanup.
- [ ] Route project creation, saves, metadata updates, undo restore, and migrations through the atomic writer.
- [ ] Serialize save requests per project and retain the renderer autosave debounce.

### Task 4: Current test contract

- [ ] Restore valid utility exports required by current business-rule tests.
- [ ] Archive retired monolithic `App.jsx` source assertions with a classification manifest.
- [ ] Replace necessary rules with current V5 component/store/IPC tests.
- [ ] Add a real `test` script and lint ignores for generated, archived, packaged, and Python dependency trees.

### Task 5: Test-server and hardware degradation

- [ ] Replace per-test Vite servers with a shared HMR-disabled random-port loader and guaranteed teardown.
- [ ] Add source and unit tests for missing models, failed device enumeration, retryable worker startup, worker shutdown, no-secondary-display fallback, and projector recreation.

### Task 6: Full verification

- [ ] Run `npm run build`, `npm run lint`, `npm test`, and `npm run dist:mac`.
- [ ] Start the formal project through `npm run electron:dev`, verify preload and CSP logs, start a second instance, and verify the first instance remains authoritative.
- [ ] Verify project JSON and SQLite integrity and report hardware-only checks separately.
