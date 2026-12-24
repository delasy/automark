import { BoltIcon } from "@heroicons/react/24/outline";
import { Chip, cn, Heading, Text } from "@huglead/ui";
import { LANDING_EXAMPLE } from "../../content/marketing-copy";
import { initialsOf } from "../../lib/initials";

const HEADING_ID = "example-lead-heading";

const labelClassName = cn("mb-1.75 text-dense/4.75 font-medium text-fg-muted");
const columnClassName = cn("flex flex-col px-4.5 pt-4.5 pb-5 md:px-6.5 md:pt-6 md:pb-6.5");

export function LandingExampleLead() {
  const { company, heading, label, message, person, post, role, sender, source, whyNow } =
    LANDING_EXAMPLE;

  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "rounded-auth bg-white/42 px-2 pt-4 pb-2 shadow-window-sm",
        "md:rounded-window md:p-4.5 md:shadow-window",
        "md:bg-linear-to-b/srgb md:from-window-top md:to-window-low md:to-[420px]",
      )}
      id="example-lead"
    >
      <Heading
        className="mb-3.5 px-2 text-lead/5.75 tracking-snug md:mt-1 md:mb-4"
        id={HEADING_ID}
        level={2}
      >
        {heading}
      </Heading>

      <article className="overflow-clip rounded-panel bg-bg shadow-panel md:rounded-dialog">
        <div
          className={cn(
            "flex items-center gap-3 border-b border-border px-4.5 py-4",
            "md:gap-3.5 md:px-6.5 md:py-5.5",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-tint",
              "text-lead font-semibold text-accent-ink md:size-12",
            )}
          >
            {initialsOf(person)}
          </span>
          <div className="min-w-0 flex-1">
            <Heading className="text-heading-19/6 md:text-title/7" level={3}>
              {person}
            </Heading>
            <Text className="mt-px text-label/5 text-fg-muted md:text-row/5.25">
              {role}, {company}
            </Text>
          </div>
          <Chip color="accent">{label}</Chip>
        </div>

        <div className="grid md:grid-cols-[minmax(0,1fr)_18rem] lg:grid-cols-[minmax(0,1fr)_22.5rem]">
          <div className={columnClassName}>
            <Text className={labelClassName}>{source}</Text>
            <blockquote
              className={cn(
                "text-heading-19/6.75 font-medium tracking-snug text-pretty text-fg md:text-title/7.5",
              )}
            >
              “{post}”
            </blockquote>

            <div className="mt-auto pt-4.5 md:pt-5.5">
              <div className="flex gap-3 rounded-control-lg bg-accent-wash px-3.75 py-3.25">
                <BoltIcon aria-hidden="true" className="size-4.75 shrink-0 text-accent" />
                <div className="flex min-w-0 flex-col gap-px">
                  <Text className="text-label/5 font-semibold text-accent-ink">Why now</Text>
                  <Text className="text-row/5.25 text-pretty text-accent-ink">{whyNow}</Text>
                </div>
              </div>
            </div>
          </div>

          <div
            className={cn(
              columnClassName,
              "border-border bg-bg-elevated max-md:border-t md:border-l",
            )}
          >
            <Text className={labelClassName}>Message</Text>
            <Text
              className={cn(
                "flex-1 rounded-panel rounded-bl-sm bg-bg px-4.5 py-4 text-prose/6.25 text-pretty",
                "shadow-panel md:px-5 md:py-4.5",
              )}
            >
              {message}
            </Text>
            <Text className="mt-3 text-label/5 text-fg-muted">{sender}</Text>
          </div>
        </div>
      </article>
    </section>
  );
}
