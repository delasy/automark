import { cn } from "@huglead/ui";
import { ROSTER_PERSON_CLASS, ROSTER_ROW_CLASS } from "./roster-styles";
import { RosterPanel } from "./RosterPanel";

const ROW_COUNT = 4;

export function MembersSkeleton() {
  return (
    <div aria-hidden="true">
      <RosterPanel>
        {Array.from({ length: ROW_COUNT }, (_, index) => (
          <li className={ROSTER_ROW_CLASS} key={index}>
            <span className="skeleton size-9 shrink-0 rounded-full" />
            <div className={ROSTER_PERSON_CLASS}>
              <span className="flex h-5.25 items-center md:h-5">
                <span className="skeleton h-3.5 w-32 max-w-full rounded-chip" />
              </span>
              <span className="flex h-4.75 items-center md:h-5">
                <span className="skeleton h-3 w-44 max-w-full rounded-chip" />
              </span>
            </div>
            <span
              className={cn(
                "skeleton h-5.5 w-16 shrink-0 rounded-chip",
                "md:h-8.5 md:w-29 md:rounded-control-sm",
              )}
            />
          </li>
        ))}
      </RosterPanel>
    </div>
  );
}
