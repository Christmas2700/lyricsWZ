# Builtin Hymn Database Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the app rely only on its bundled hymn database and remove runtime dependence on `/Applications/极演投影.app`.

**Architecture:** Keep the existing SQLite schema and search flow, but change database bootstrapping so Electron always resolves the bundled `user-data/external-db/JiyanSongs.db` first and copies it into the writable user-data area on demand. Preserve the renderer search UI while removing external-app extraction assumptions from IPC messages and tests.

**Tech Stack:** Electron main/preload, React renderer, Node.js test runner, SQLite via Python subprocess.

---

### Task 1: Lock in source-level regression tests

**Files:**
- Create: `tests/hymn-database-source.test.mjs`
- Modify: `tests/project-ipc-source.test.mjs`

- [ ] Add tests that fail if `electron/main.cjs` still references `/Applications/极演投影.app` or `db.zip`.
- [ ] Add tests that require a bundled database resolver/copy path and preload API exposure to remain intact.

### Task 2: Implement bundled database bootstrap

**Files:**
- Modify: `electron/main.cjs`

- [ ] Add helpers that resolve the bundled `user-data/external-db/JiyanSongs.db` from dev and packaged environments.
- [ ] Add an ensure/copy routine that materializes the writable database before inspect/search calls.
- [ ] Remove `db.zip` extraction logic and any hard dependency on `/Applications/极演投影.app`.

### Task 3: Keep renderer behavior stable while removing external-app wording

**Files:**
- Modify: `src/App.jsx`
- Modify: `electron/preload.cjs`

- [ ] Keep the renderer APIs callable without changing the search feature shape.
- [ ] Update status text so users see “诗歌数据库” / “内置诗歌库” wording instead of “极演数据库”.

### Task 4: Verify end-to-end behavior

**Files:**
- Verify only

- [ ] Run targeted node tests for startup/project/database regressions.
- [ ] Run `npm run build`.
- [ ] Validate the bundled app resources still contain `user-data/external-db/JiyanSongs.db`.
