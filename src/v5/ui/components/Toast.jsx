import { useEffect, useEffectEvent } from "react";

export default function Toast({ notification, onDismiss, duration = 2500 }) {
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (!notification) return undefined;

    const timer = window.setTimeout(() => {
      dismiss(notification.id);
    }, duration);

    return () => window.clearTimeout(timer);
  }, [notification, duration]);

  if (!notification) return null;

  const isError = notification.type === "error";

  return (
    <div className="app-toast-container">
      <div
        className={`app-toast ${isError ? "is-error" : "is-success"}`}
        role={isError ? "alert" : "status"}
      >
        {notification.message}
      </div>
    </div>
  );
}
