import test from "node:test";
import assert from "node:assert/strict";

import {
  APP_ROUTES,
  createRuntimeProjectMeta,
  getProjectFallbackMessage,
  getProjectGateRoute,
  getProjectRouteAfterExit,
  getProjectViewMode,
  isProjectGateRoute,
  resolveStartupProjectStrategy,
} from "./appStartup.js";

test("falls back to console runtime when project management APIs are unavailable", () => {
  const strategy = resolveStartupProjectStrategy({
    hasProjectManagement: false,
    projects: [
      { id: "ignored", updatedAt: "2026-06-27T09:00:00.000Z" },
    ],
  });

  assert.equal(strategy.route, APP_ROUTES.CONSOLE);
  assert.equal(strategy.projectViewMode, "console");
  assert.equal(strategy.reason, "runtime-no-manager");
  assert.equal(strategy.shouldUseRuntimeProject, true);
});

test("routes startup to the project manager when projects already exist", () => {
  const strategy = resolveStartupProjectStrategy({
    hasProjectManagement: true,
    projects: [
      { id: "older", updatedAt: "2026-06-27T08:00:00.000Z" },
      { id: "latest", updatedAt: "2026-06-27T10:00:00.000Z" },
    ],
  });

  assert.equal(strategy.route, APP_ROUTES.PROJECT_MANAGER);
  assert.equal(strategy.projectViewMode, "projectManager");
  assert.equal(strategy.reason, "project-manager");
  assert.equal(strategy.openProjectId, null);
  assert.equal(strategy.shouldUseRuntimeProject, false);
});

test("routes startup to the project manager when no project exists yet", () => {
  const strategy = resolveStartupProjectStrategy({
    hasProjectManagement: true,
    projects: [],
  });

  assert.equal(strategy.route, APP_ROUTES.PROJECT_MANAGER);
  assert.equal(strategy.projectViewMode, "projectManager");
  assert.equal(strategy.reason, "project-manager");
  assert.equal(strategy.shouldUseRuntimeProject, false);
});

test("projector windows skip the project gate and stay on console", () => {
  const strategy = resolveStartupProjectStrategy({
    hasProjectManagement: true,
    isProjectorWindow: true,
    projects: [{ id: "project-1" }],
  });

  assert.equal(strategy.route, APP_ROUTES.CONSOLE);
  assert.equal(strategy.projectViewMode, "console");
  assert.equal(strategy.reason, "projector");
});

test("project gate route chooses selector when projects exist", () => {
  assert.equal(getProjectGateRoute([{ id: "project-1" }]), APP_ROUTES.PROJECT_SELECTOR);
});

test("project gate route chooses manager when project list is empty", () => {
  assert.equal(getProjectGateRoute([]), APP_ROUTES.PROJECT_MANAGER);
});

test("maps route paths to internal view modes", () => {
  assert.equal(getProjectViewMode(APP_ROUTES.PROJECT_MANAGER), "projectManager");
  assert.equal(getProjectViewMode(APP_ROUTES.PROJECT_SELECTOR), "projectSelector");
  assert.equal(getProjectViewMode(APP_ROUTES.CONSOLE), "console");
  assert.equal(getProjectViewMode("/unknown"), "booting");
});

test("builds runtime metadata without a persisted project id", () => {
  const runtimeProject = createRuntimeProjectMeta();

  assert.equal(runtimeProject.id, null);
  assert.equal(runtimeProject.name, "临时运行项目");
  assert.equal(runtimeProject.runtime, true);
});

test("returns the console route after exit by default", () => {
  assert.equal(getProjectRouteAfterExit(), APP_ROUTES.CONSOLE);
});

test("returns the manager route after exit when projects still exist", () => {
  assert.equal(
    getProjectRouteAfterExit({
      openProjectManager: true,
      projects: [{ id: "project-1" }],
    }),
    APP_ROUTES.PROJECT_MANAGER,
  );
});

test("returns the manager route after exit when no projects remain", () => {
  assert.equal(
    getProjectRouteAfterExit({
      openProjectManager: true,
      projects: [],
    }),
    APP_ROUTES.PROJECT_MANAGER,
  );
});

test("recognizes project gate routes", () => {
  assert.equal(isProjectGateRoute(APP_ROUTES.PROJECT_MANAGER), true);
  assert.equal(isProjectGateRoute(APP_ROUTES.PROJECT_SELECTOR), true);
  assert.equal(isProjectGateRoute(APP_ROUTES.CONSOLE), false);
});

test("uses a non-blocking runtime fallback message when project APIs are unavailable", () => {
  assert.equal(
    getProjectFallbackMessage("打开项目"),
    "项目能力不可用，已继续使用临时运行项目",
  );
});
