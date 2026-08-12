import { useState } from "react";

const STATUS_TYPES = new Set(["normal", "warning", "error"]);

export function StatusIndicator({ label, status = "warning", title, detail }) {
  const normalizedStatus = STATUS_TYPES.has(status) ? status : "warning";
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const detailText = detail || title;

  return (
    <span
      className={`status-indicator status-indicator--${normalizedStatus}${isDetailOpen ? " is-detail-open" : ""}`}
      title={detailText}
      role={detailText ? "button" : undefined}
      tabIndex={detailText ? 0 : undefined}
      aria-expanded={detailText ? isDetailOpen : undefined}
      onClick={detailText ? () => setIsDetailOpen((isOpen) => !isOpen) : undefined}
      onKeyDown={detailText ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setIsDetailOpen((isOpen) => !isOpen);
        }
      } : undefined}
      onBlur={() => setIsDetailOpen(false)}
    >
      <span className="status-indicator__dot" aria-hidden="true" />
      <span className="status-indicator__label">{label}</span>
      {detailText && (
        <span className="status-indicator__detail" role="tooltip">{detailText}</span>
      )}
    </span>
  );
}

export default StatusIndicator;
