
interface StatusBadgeProps {
  status: string;
  label?: string;
}

export default function StatusBadge({
  status,
  label,
}: StatusBadgeProps) {
  const normalizedStatus = status
    .toLowerCase()
    .replace(/\s+/g, "-");

  const statusClasses: Record<string, string> = {
    passed: "status-success",
    completed: "status-success",
    approved: "status-success",
    submitted: "status-success",
    active: "status-success",

    pending: "status-warning",
    "at-risk": "status-warning",
    upcoming: "status-warning",
    "in-progress": "status-warning",

    failing: "status-danger",
    declined: "status-danger",
    rejected: "status-danger",
    overdue: "status-danger",

    inactive: "status-neutral",
  };

  const badgeClass =
    statusClasses[normalizedStatus] || "status-neutral";

  const displayLabel =
    label ||
    status.replace(/-/g, " ");

  return (
    <span className={`status-badge ${badgeClass}`}>
      <span className="status-dot" />
      {displayLabel}
    </span>
  );
}
