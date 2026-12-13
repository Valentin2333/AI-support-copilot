import { cn } from "./cn";

export function SkeletonBlock({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("skeleton-block block", className)} />;
}

export function SkeletonRegion({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div aria-busy="true" className="relative">
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className={cn("skeleton-region", className)}>{children}</div>
    </div>
  );
}
