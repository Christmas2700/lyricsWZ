export const DEFAULT_AUTOSAVE_DEBOUNCE_MS = 1000;

export function createDirtySaveCoordinator({
  getSnapshot,
  save,
  onStatusChange = () => {},
  debounceMs = DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout
} = {}) {
  if (typeof getSnapshot !== "function") throw new TypeError("getSnapshot must be a function");
  if (typeof save !== "function") throw new TypeError("save must be a function");

  let timerId = null;
  let inFlight = null;
  let isDirty = false;
  let isSaving = false;
  let status = "saved";
  let version = 0;
  let disposed = false;
  const deferredDirtyKeys = new Set();

  function setStatus(nextStatus) {
    status = nextStatus;
    onStatusChange(nextStatus);
  }

  function clearPendingTimer() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function schedule() {
    if (disposed || !isDirty) return;
    clearPendingTimer();
    timerId = setTimer(() => {
      timerId = null;
      const promise = startSave();
      promise.catch(() => {});
      return promise;
    }, debounceMs);
  }

  function startSave() {
    if (disposed || !isDirty) return Promise.resolve();
    if (inFlight) return inFlight;

    const saveVersion = version;
    const snapshot = getSnapshot();
    isSaving = true;
    setStatus("saving");

    inFlight = Promise.resolve()
      .then(() => save(snapshot))
      .then(() => {
        if (version === saveVersion) {
          isDirty = false;
          setStatus(deferredDirtyKeys.size > 0 ? "pending" : "saved");
        } else if (isDirty) {
          setStatus("pending");
        } else {
          setStatus("saved");
        }
      })
      .catch((error) => {
        isDirty = true;
        setStatus("failed");
        throw error;
      })
      .finally(() => {
        isSaving = false;
        inFlight = null;
        if (isDirty && version !== saveVersion && status !== "failed") {
          schedule();
        }
      });

    return inFlight;
  }

  function markDirty({ schedule: shouldSchedule = true } = {}) {
    if (disposed) return;
    version += 1;
    isDirty = true;
    setStatus("pending");
    if (shouldSchedule) schedule();
  }

  function markDeferredDirty(key) {
    if (disposed || typeof key !== "string" || key.length === 0) return;
    version += 1;
    deferredDirtyKeys.add(key);
    setStatus("pending");
  }

  function commitDeferredDirty(key, { schedule: shouldSchedule = true } = {}) {
    if (disposed || !deferredDirtyKeys.delete(key)) return;
    markDirty({ schedule: shouldSchedule });
  }

  function clearDeferredDirty(key) {
    if (disposed || !deferredDirtyKeys.delete(key)) return;
    if (!isDirty && !inFlight && deferredDirtyKeys.size === 0) {
      setStatus("saved");
    }
  }

  function reset() {
    version += 1;
    isDirty = false;
    deferredDirtyKeys.clear();
    clearPendingTimer();
    setStatus("saved");
  }

  async function flush() {
    clearPendingTimer();
    if (inFlight) {
      await inFlight;
      clearPendingTimer();
    }
    if (isDirty) {
      await startSave();
    }
  }

  async function saveIfDirty() {
    const hadPendingWork = Boolean(inFlight || isDirty || deferredDirtyKeys.size > 0);
    clearPendingTimer();

    while (inFlight || isDirty) {
      if (inFlight) {
        await inFlight;
        clearPendingTimer();
        continue;
      }
      await startSave();
      clearPendingTimer();
    }

    return hadPendingWork;
  }

  function dispose() {
    disposed = true;
    deferredDirtyKeys.clear();
    clearPendingTimer();
  }

  function getState() {
    return {
      isDirty: isDirty || deferredDirtyKeys.size > 0,
      isSaving,
      status,
      version,
      deferredDirtyKeys: [...deferredDirtyKeys].sort()
    };
  }

  return {
    markDirty,
    markDeferredDirty,
    commitDeferredDirty,
    clearDeferredDirty,
    reset,
    flush,
    saveIfDirty,
    dispose,
    getState
  };
}
