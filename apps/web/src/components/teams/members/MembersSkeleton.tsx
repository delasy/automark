const ROW_COUNT = 4;

export function MembersSkeleton() {
  return (
    <ul className="flex flex-col divide-y divide-border" aria-hidden="true">
      {Array.from({ length: ROW_COUNT }, (_, index) => (
        <li
          className="flex animate-pulse flex-wrap items-center gap-x-3 gap-y-2 px-2 py-3"
          key={index}
          style={{ animationDelay: `${index * 80}ms` }}
        >
          <div className="size-9 flex-shrink-0 rounded-lg bg-border" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-3 w-32 max-w-full rounded bg-border" />
            <div className="h-2.5 w-44 max-w-full rounded bg-border" />
          </div>
          <div className="h-6 w-full flex-shrink-0 rounded bg-border sm:w-20" />
        </li>
      ))}
    </ul>
  );
}
