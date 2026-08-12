export async function runProjectManagerTransition({
  transitionRef,
  prepare,
  saveIfDirty,
  closeProjection = async () => true,
  clearEditorContext,
  navigate,
  onStart = () => {},
  onCancel = () => {},
  onError = () => {}
}) {
  if (transitionRef.current) return transitionRef.current;

  const transition = (async () => {
    onStart();
    try {
      await prepare();
      await saveIfDirty();
      const didCloseProjection = await closeProjection();
      if (didCloseProjection === false) {
        onCancel();
        return { entered: false, canceled: true };
      }
      clearEditorContext();
      navigate();
      return { entered: true };
    } catch (error) {
      onError(error);
      return { entered: false, error };
    }
  })();

  transitionRef.current = transition;
  try {
    return await transition;
  } finally {
    if (transitionRef.current === transition) {
      transitionRef.current = null;
    }
  }
}
