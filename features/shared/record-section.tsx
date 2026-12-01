import { Input } from "@/components/ui/input";
import { PageHeader } from "./page-header";
export function Section({
  title,
  description,
  query,
  setQuery,
  actions,
  children,
}: {
  title: string;
  description: string;
  query: string;
  setQuery: (value: string) => void;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5">
      <PageHeader title={title} description={description}>
        <Input
          className="sm:w-72"
          type="search"
          placeholder={`Search ${title.toLowerCase()}…`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {actions}
      </PageHeader>
      <div className="space-y-3">{children}</div>
    </div>
  );
}
/** The message shown where a list has no rows, with the screen's add
 * action when the list is empty rather than filtered. */
export function Empty({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-sm text-stone-400">
      <p>{children}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export const sessionTabClass =
  "rounded-md px-3 py-2 text-sm text-stone-400 outline-none focus-visible:ring-2 focus-visible:ring-amber-300 data-[state=active]:bg-white/10 data-[state=active]:text-amber-200";
