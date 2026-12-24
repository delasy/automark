import { cn, Heading } from "@huglead/ui";
import { LANDING_STEPS_HEADING } from "../../content/marketing-copy";
import { marketingHeadingClassName } from "../marketing/marketing-type.constant";
import { SetupSteps } from "../SetupSteps";

const HEADING_ID = "how-it-works-heading";

export function LandingSteps() {
  return (
    <section aria-labelledby={HEADING_ID} className="mt-14 md:mt-21" id="how-it-works">
      <Heading
        className={cn(marketingHeadingClassName(28, 34), "mb-4 md:mb-5.5")}
        id={HEADING_ID}
        level={2}
      >
        {LANDING_STEPS_HEADING}
      </Heading>

      <SetupSteps />
    </section>
  );
}
