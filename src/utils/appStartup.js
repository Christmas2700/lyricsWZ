export const APP_ROUTES = Object.freeze({
  PROJECT_MANAGER: "/project-manager",
  PROJECT_SELECTOR: "/project-selector",
  CONSOLE: "/console",
});

export const RUNTIME_PROJECT_NAME = "临时运行项目";

export function getProjectGateRoute(projects = []) {
  return Array.isArray(projects) && projects.length > 0
    ? APP_ROUTES.PROJECT_SELECTOR
    : APP_ROUTES.PROJECT_MANAGER;
}

export function getProjectViewMode(route = APP_ROUTES.CONSOLE) {
  switch (route) {
    case APP_ROUTES.PROJECT_MANAGER:
      return "projectManager";
    case APP_ROUTES.PROJECT_SELECTOR:
      return "projectSelector";
    case APP_ROUTES.CONSOLE:
      return "console";
    default:
      return "booting";
  }
}

export function isProjectGateRoute(route = "") {
  return route === APP_ROUTES.PROJECT_MANAGER || route === APP_ROUTES.PROJECT_SELECTOR;
}

export function resolveStartupProjectStrategy({
  hasProjectManagement = false,
  isProjectorWindow = false,
} = {}) {
  if (isProjectorWindow) {
    return {
      route: APP_ROUTES.CONSOLE,
      projectViewMode: getProjectViewMode(APP_ROUTES.CONSOLE),
      reason: "projector",
      shouldUseRuntimeProject: false,
      shouldCreateProject: false,
      openProjectId: null,
    };
  }

  if (!hasProjectManagement) {
    return {
      route: APP_ROUTES.CONSOLE,
      projectViewMode: getProjectViewMode(APP_ROUTES.CONSOLE),
      reason: "runtime-no-manager",
      shouldUseRuntimeProject: true,
      shouldCreateProject: false,
      openProjectId: null,
    };
  }

  const route = APP_ROUTES.PROJECT_MANAGER;

  return {
    route,
    projectViewMode: getProjectViewMode(route),
    reason: "project-manager",
    shouldUseRuntimeProject: false,
    shouldCreateProject: false,
    openProjectId: null,
  };
}

export function createRuntimeProjectMeta() {
  return {
    id: null,
    name: RUNTIME_PROJECT_NAME,
    runtime: true,
  };
}

export function getProjectRouteAfterExit(options = {}) {
  if (options.openProjectManager === true) {
    return APP_ROUTES.PROJECT_MANAGER;
  }

  return APP_ROUTES.CONSOLE;
}

export function getProjectFallbackMessage() {
  return "项目能力不可用，已继续使用临时运行项目";
}
