"use client";

import type { ReactNode } from "react";

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg bg-black/25 p-2">
      <p className="text-[10px] uppercase tracking-wider text-stone-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-stone-200">{value}</p>
    </div>
  );
}
