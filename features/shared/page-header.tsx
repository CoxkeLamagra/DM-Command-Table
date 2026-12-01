import type { ReactNode } from "react";

/** The heading every workspace screen starts with: eyebrow, serif title,
 * description and, on the right, the screen's actions. The actions move to
 * their own row when they do not fit beside the title. */
export function PageHeader({
  eyebrow = "Campaign workspace",
  title,
  description,
  children,
  className = "",
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={`flex flex-col gap-4 xl:flex-row xl:flex-wrap xl:items-end xl:justify-between ${className}`}
    >
      <div className="xl:min-w-80 xl:flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
          {eyebrow}
        </p>
        <h1 className="mt-1 font-serif text-3xl text-stone-100">{title}</h1>
        {description && (
          <div className="mt-1 text-sm text-stone-400">{description}</div>
        )}
      </div>
      {children && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:ml-auto xl:justify-end">
          {children}
        </div>
      )}
    </header>
  );
}
