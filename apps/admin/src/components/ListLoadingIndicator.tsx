import { LoaderCircle } from "lucide-react";

type ListLoadingIndicatorProps = {
  label: string;
  compact?: boolean;
};

export default function ListLoadingIndicator({
  label,
  compact = false,
}: ListLoadingIndicatorProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-center gap-2 text-sm text-slate-500 ${compact ? "py-3" : "py-12"}`}
    >
      <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin text-emerald-700" />
      <span>{label}</span>
    </div>
  );
}
