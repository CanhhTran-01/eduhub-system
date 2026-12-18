import { getStatus, type StatusTone } from "../../utils/statusLabels";
import "./status-badge.css";

export function StatusBadge({
  status,
  label,
  tone,
}: {
  status?: unknown;
  label?: string;
  tone?: StatusTone;
}) {
  const display = getStatus(status);
  return (
    <span className="status-badge" data-tone={tone ?? display.tone}>
      {label ?? display.label}
    </span>
  );
}
