import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">{icon}</div> : null}
      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h3>
      {description ? <p className="mt-1.5 max-w-sm text-sm leading-6 text-slate-500">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
