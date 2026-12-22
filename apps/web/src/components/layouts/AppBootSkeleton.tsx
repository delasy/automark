import { cn } from "@automark/ui";

const BAR = cn("skeleton rounded-sm");
const NAV_ROW_WIDTHS = [
  cn("w-14"),
  cn("w-12"),
  cn("w-16"),
  cn("w-14"),
  cn("w-11"),
  cn("w-18"),
  cn("w-12"),
  cn("w-16"),
  cn("w-15"),
];

export function AppBootSkeleton() {
  return (
    <div className="flex h-full overflow-hidden bg-bg-elevated">
      <aside
        aria-hidden="true"
        className="hidden w-60 flex-shrink-0 flex-col gap-1 px-2 pt-3 pb-3 lg:flex lg:in-data-sidebar-collapsed:hidden"
      >
        <div className="flex h-11 shrink-0 items-center gap-2.5 px-2">
          <span className={cn(BAR, "size-5.5 rounded-[22%]")} />
          <span className="flex flex-col gap-1">
            <span className={cn(BAR, "h-3 w-24")} />
            <span className={cn(BAR, "h-2.5 w-16")} />
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-0.5">
          {NAV_ROW_WIDTHS.map((width, index) => (
            <span className="flex h-8 shrink-0 items-center gap-2.5 px-2.5" key={index}>
              <span className={cn(BAR, "size-4")} />
              <span className={cn(BAR, "h-3", width)} />
            </span>
          ))}
        </div>

        <div className="flex h-11 shrink-0 items-center gap-2.5 px-2">
          <span className={cn(BAR, "size-7 rounded-full")} />
          <span className="flex flex-col gap-1">
            <span className={cn(BAR, "h-3 w-24")} />
            <span className={cn(BAR, "h-2.5 w-32")} />
          </span>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          className={cn(
            "relative m-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-card bg-bg",
            "lg:ml-0 lg:in-data-sidebar-collapsed:ml-2",
            "overlay-ring after:inset-ring-border",
          )}
        >
          <header className="flex h-12 flex-shrink-0 items-center gap-2 border-b border-border px-2.5">
            <span className="grid size-11 flex-shrink-0 place-items-center lg:size-7">
              <span className={cn(BAR, "size-4")} />
            </span>
          </header>

          <section className="min-h-0 flex-1 p-6 lg:p-8">
            <div className="mx-auto flex max-w-[1100px] flex-col gap-6">
              <div className="flex flex-col gap-2">
                <span className={cn(BAR, "h-4 w-16")} />
                <span className={cn(BAR, "h-8 w-40")} />
              </div>
              <span className={cn(BAR, "h-40 rounded-xl")} />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
