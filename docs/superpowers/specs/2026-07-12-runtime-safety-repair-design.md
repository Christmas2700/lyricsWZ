# Runtime Safety Repair Design

## Goal

Repair the audited preload, persistence, process-lifecycle, CSP, and test-suite failures without restoring the retired monolithic `App.jsx` architecture or touching user data and old-version directories.

## Architecture

The Electron main process remains the owner of filesystem writes, window lifecycle, device/worker lifecycle, and security headers. The preload remains a narrow CommonJS bridge with context isolation. Project documents use a dedicated atomic writer and per-project save queue. Current V5 module tests remain authoritative; old source-text assertions against the retired monolithic UI are archived with an explicit classification manifest and replaced by tests against current V5 components, stores, utilities, and IPC contracts.

## Error handling

Preload helper failures log a structured error and retain only a minimal URL fallback so unrelated bridge methods remain available. Atomic writes create and sync a temporary file, preserve the previous valid document as `.bak`, atomically rename the temporary file, and remove temporary artifacts on failure. Voice and display failures return structured status messages and leave the application restartable.

## Security

Development CSP permits only the Vite localhost origin and development WebSocket connection. Packaged CSP removes development origins, forbids objects, framing, and base changes, and permits only application-owned resources required by the current renderer. A single-instance lock is acquired before `whenReady` registers data-writing IPC handlers.

## Verification

Use TDD for each repair, then run only scripts declared in `package.json`: build, lint, test, package, and `electron:dev`. Electron desktop logs—not browser output—are the UI/runtime evidence. Existing user projects are read and written only through a temporary audit project or temporary test directories; production project files are checked for parse integrity but not mutated for destructive testing.
