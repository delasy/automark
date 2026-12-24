import { cn, Heading, Text } from "@huglead/ui";
import { LANDING_STEPS } from "../content/marketing-copy";
import { marketingSurfaceClassName } from "./marketing/marketing-surface.constant";

export function SetupSteps() {
  return (
    <ol className="grid gap-3.5 md:grid-cols-3">
      {LANDING_STEPS.map(({ detail, title }, index) => (
        <li
          className={cn(
            marketingSurfaceClassName,
            "flex gap-3.5 p-4.5 md:flex-col md:gap-4.5 md:px-6 md:pt-5.5 md:pb-6.5",
          )}
          key={title}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-7.5 shrink-0 items-center justify-center rounded-control bg-accent-tint",
              "text-row font-semibold text-accent-ink tabular-nums",
            )}
          >
            {index + 1}
          </span>

          <div className="min-w-0">
            <Heading className="text-heading-19/6.25" level={3}>
              {title}
            </Heading>
            <Text className="mt-1 text-card/5.5 text-fg-muted">{detail}</Text>
          </div>
        </li>
      ))}
    </ol>
  );
}
