# Retired monolithic App source tests

These tests are archived, not deleted. They asserted exact JSX/CSS text from the retired monolithic `src/App.jsx` implementation. `src/App.jsx` now intentionally delegates to `src/v5/ui/V5AppShell.jsx`, whose docks and outputs are split into focused components.

Classification:

- Console sizing and projection layout are replaced by `src/v5/ui/dockLayout.test.js`, `src/v5/outputs/outputScale.test.js`, `src/v5/outputs/outputContracts.test.js`, `src/layout/consoleStageLayout.test.js`, and the render tests.
- Keyboard business rules are covered by `src/v5/ui/V5AppShellMigration.test.js`, current keyboard utility tests, lyric-page navigation tests, and projection-store tests.
- Projection title and snapshot immutability rules are covered by `tests/projection-snapshot.test.mjs`, `src/v5/runtime/projectionRuntimeAdapter.test.js`, and render-engine tests.
- Slide groups, pages, images, and ordering are covered by `src/utils/slideGroups.test.js`, `src/utils/slideEditorState.test.js`, stage-engine tests, and project-asset/package tests.
- Startup routing is covered by `src/utils/appStartup.test.js` and `src/v5/ui/V5AppShellMigration.test.js`.

The archived files must not be restored to the active suite unless rewritten against a current module boundary. They remain available as historical acceptance notes.
