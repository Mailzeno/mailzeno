import { CheckCircle2, XCircle, Clock, Eye, MousePointerClick } from "lucide-react";

const STATUS_CONFIG: Record<
  string,
  { bg: string; text: string; icon: typeof CheckCircle2 }
> = {
  sent: {
    bg: "bg-emerald-500/10 dark:bg-emerald-400/10",
    text: "text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  opened: {
    bg: "bg-sky-500/10 dark:bg-sky-400/10",
    text: "text-sky-600 dark:text-sky-400",
    icon: Eye,
  },
  clicked: {
    bg: "bg-violet-500/10 dark:bg-violet-400/10",
    text: "text-violet-600 dark:text-violet-400",
    icon: MousePointerClick,
  },
  failed: {
    bg: "bg-red-500/10 dark:bg-red-400/10",
    text: "text-red-600 dark:text-red-400",
    icon: XCircle,
  },
};

const DEFAULT_CONFIG = {
  bg: "bg-muted",
  text: "text-muted-foreground",
  icon: Clock,
};

export function StatusBadge({ status }: { status: string }) {
  const config = STATUS_CONFIG[status] ?? DEFAULT_CONFIG;
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full capitalize ${config.bg} ${config.text}`}
    >
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}

/**
 * Furthest engagement stage for a log row:
 * sent -> opened -> clicked (failed/pending pass through unchanged).
 */
export function engagementStatus(log: {
  status: string;
  open_count?: number | null;
  click_count?: number | null;
}): string {
  if (log.status !== "sent") return log.status;
  if ((log.click_count ?? 0) > 0) return "clicked";
  if ((log.open_count ?? 0) > 0) return "opened";
  return "sent";
}
